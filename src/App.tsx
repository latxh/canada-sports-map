import {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Theme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';
import {BottomSheet} from '@astryxdesign/core/BottomSheet';
import {VisuallyHidden} from '@astryxdesign/core/VisuallyHidden';
import {LEAGUE_ORDER, TEAMS, TEAM_BY_ID, citiesWithTeams, isPlayingNow, type LeagueFilter, type LeagueId, type Team} from './data';
import {LOGOS} from './data/logos';
import {logoAsset} from './visuals/Logos';
import {latestEra} from './lib/venues';
import {SportsMap, type MapTakeover} from './components/SportsMap';
import {Skeleton} from '@astryxdesign/core/Skeleton';
import {VStack} from '@astryxdesign/core/VStack';
import {loadSportsLogos} from './lib/sportslogos';
import {LeagueSelect, SiteMenu, type Appearance} from './components/HeaderControls';
import {MapToolToggles, PinCard, distanceColor, distanceKm, type LatLon, type PinDistance} from './components/MapTools';
import {DESKTOP_QUERY, TOUCH_QUERY, useMediaQuery} from './hooks/useMediaQuery';
import {TrophyDefs} from './visuals/TrophyDefs';
import {useHashRoute} from './hooks/useHashRoute';
import {SITE_URL, shareEntryFor} from './og/manifest';
import {trackEvent, trackPageView} from './lib/analytics';
import {whatIfTeams} from './data/whatIf';
import {territorySites} from './lib/closest';
import {loadPopulation, territoryPopulations, type PopulationGrid} from './lib/population';
import {TerritoryCard, TerritoryList, type TerritoryRow} from './components/TerritoryCard';
import {PanelFrame} from './components/PanelFrame';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {ClosestIcon} from './components/icons';

const PANEL_WIDTH = 400;
const PANEL_GUTTER = 12;
/** Height of the floating top controls plus their gutter; the panel and map fit below it. */
const CHROME_H = 64;
/** The closest-team drawer's height beyond its contents: its handle and padding. */
const TERRITORY_SHEET_CHROME = 40;
// The city and team panels and the credits are their own chunks, loaded when first needed (and
// prefetched once the map is up). A shared link to a city or team starts fetching straight away.
// Once loaded, the panels render directly: a lazy component suspends on every first mount,
// and React then holds the content back for a moment even when the code is already here.
let panels: typeof import('./components/Panels') | null = null;
const loadPanels = () => import('./components/Panels').then((m) => (panels = m));
if (/^#\/(city|team)\//.test(window.location.hash)) void loadPanels();
const LazyCityPanel = lazy(() => loadPanels().then((m) => ({default: m.CityPanel})));
const LazyTeamPanel = lazy(() => loadPanels().then((m) => ({default: m.TeamPanel})));
const CreditsDialog = lazy(() => import('./components/CreditsDialog').then((m) => ({default: m.CreditsDialog})));

/** While a panel's chunk loads: its title row and a few blocks. */
function PanelSkeleton() {
  return (
    <VStack gap={4}>
      <Skeleton width="60%" height={28} />
      <Skeleton width="100%" height={180} />
      <Skeleton width="100%" height={120} />
    </VStack>
  );
}

/** Half the width of the centred controls pill (league picker + menu), for overlap checks. */
const PILL_HALF = 104;

/** Background colours for map takeovers, where the logo would vanish on the team's primary colour. */
const TAKEOVER_BACKGROUND: Record<string, string> = {
  'toronto-blue-jays': '#6cace4',
  // The Tempo logo is solid bordeaux, so it sits on the team's borealis blue.
  'toronto-tempo': '#b3c7e7',
};

/** Logos to use for a takeover instead of today's: the Raptors' original 1995 logo (SportsLogos.net). */
const TAKEOVER_LOGO: Record<string, string> = {
  'toronto-raptors': `${import.meta.env.BASE_URL}sportslogos/toronto-raptors/logo-1996-kqmesaae0efg-lg.webp`,
};

/** The league's only current Canadian team, if it has exactly one (the Raptors, the Blue Jays, the Tempo). */
function soleCurrentTeam(league: LeagueId): Team | undefined {
  const current = TEAMS.filter((t) => t.league === league && isPlayingNow(t));
  return current.length === 1 ? current[0] : undefined;
}

/**
 * When a team is the only current Canadian team in its league, its logo takes over the map of
 * Canada while its page is open or its league is the filter.
 */
function takeoverFor(team: Team | undefined): MapTakeover | null {
  if (!team || !isPlayingNow(team) || soleCurrentTeam(team.league) !== team) return null;
  const logo = LOGOS[team.id];
  if (!logo) return null;
  return {
    id: team.id,
    logoHref: TAKEOVER_LOGO[team.id] ?? logoAsset(logo.file),
    background: TAKEOVER_BACKGROUND[team.id] ?? latestEra(team).colors[0],
    label: team.name,
  };
}

/** Storage and history can throw inside sandboxed frames (e.g. embedded previews); fail soft. */
function safely<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function initialAppearance(): Appearance {
  const stored = safely(() => localStorage.getItem('csa-appearance'), null);
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
}

function initialLeague(): LeagueFilter {
  const param = new URLSearchParams(window.location.search).get('league');
  return param && (LEAGUE_ORDER as string[]).includes(param) ? (param as LeagueId) : 'all';
}

function initialPin(): LatLon | null {
  const [lat, lon] = (new URLSearchParams(window.location.search).get('pin') ?? '').split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? {lat, lon} : null;
}

export function App() {
  const [appearance, setAppearance] = useState<Appearance>(initialAppearance);
  const [league, setLeague] = useState<LeagueFilter>(initialLeague);
  const [pin, setPin] = useState<LatLon | null>(initialPin);
  // The two map modes (Closest team, Drop a pin) are exclusive.
  const [isPinMode, setIsPinMode] = useState(() => initialPin() !== null);
  const [locateError, setLocateError] = useState(false);
  const [showClosest, setShowClosest] = useState(() => initialPin() === null && new URLSearchParams(window.location.search).get('closest') === '1');
  // Closest team: what-if teams switched on (ids from whatIfTeams), kept in the URL.
  const [whatIfOn, setWhatIfOn] = useState<string[]>(() => (new URLSearchParams(window.location.search).get('whatif') ?? '').split(',').filter(Boolean));
  const [population, setPopulation] = useState<PopulationGrid | null>(null);
  // Phones: whether the closest-team drawer is up (it opens with the view).
  const [isTerritorySheetOpen, setIsTerritorySheetOpen] = useState(true);
  // Its contents' height, so the map can keep clear of it when it's fully open (it hugs them).
  const [territorySheetContentH, setTerritorySheetContentH] = useState(0);
  const territorySheetObserver = useRef<ResizeObserver | null>(null);
  const measureTerritorySheet = useCallback((el: HTMLElement | null) => {
    territorySheetObserver.current?.disconnect();
    if (!el) return;
    territorySheetObserver.current = new ResizeObserver(([entry]) => setTerritorySheetContentH(Math.round(entry.contentRect.height)));
    territorySheetObserver.current.observe(el);
  }, []);
  const [isCreditsOpen, setIsCreditsOpen] = useState(false);
  // Credits load the first time they're opened, then stay mounted so the dialog can animate closed.
  const [hasOpenedCredits, setHasOpenedCredits] = useState(false);
  useEffect(() => {
    if (isCreditsOpen) setHasOpenedCredits(true);
  }, [isCreditsOpen]);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const isTouch = useMediaQuery(TOUCH_QUERY);
  const [route, navigate] = useHashRoute();

  useEffect(() => {
    safely(() => localStorage.setItem('csa-appearance', appearance), undefined);
    document.documentElement.style.colorScheme = appearance === 'system' ? 'light dark' : appearance;
  }, [appearance]);

  // Keep the league in the query string so a view can be shared.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (league === 'all') params.delete('league');
    else params.set('league', league);
    params.delete('view'); // the retired Population and Championships layers
    params.delete('year');
    if (pin) params.set('pin', `${pin.lat.toFixed(3)},${pin.lon.toFixed(3)}`);
    else params.delete('pin');
    if (showClosest) params.set('closest', '1');
    else params.delete('closest');
    const shownWhatIfs = showClosest ? whatIfTeams(league).filter((w) => whatIfOn.includes(w.id)) : [];
    if (shownWhatIfs.length) params.set('whatif', shownWhatIfs.map((w) => w.id).join(','));
    else params.delete('whatif');
    const qs = params.toString();
    safely(() => history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`), undefined);
  }, [league, pin, showClosest, whatIfOn]);

  const mapCities = useMemo(() => citiesWithTeams(league), [league]);

  // Closest team: territories (with any what-ifs switched on) and the people in each.
  const whatIfOptions = useMemo(() => whatIfTeams(league), [league]);
  const activeWhatIfs = useMemo(() => whatIfOptions.filter((w) => whatIfOn.includes(w.id)), [whatIfOptions, whatIfOn]);
  const sites = useMemo(() => (showClosest ? territorySites(mapCities, league, activeWhatIfs) : []), [showClosest, mapCities, league, activeWhatIfs]);
  useEffect(() => {
    if (!showClosest || population) return;
    let alive = true;
    loadPopulation().then((g) => alive && setPopulation(g));
    return () => {
      alive = false;
    };
  }, [showClosest, population]);
  const territoryRows = useMemo<TerritoryRow[] | null>(() => {
    if (!population || !sites.length) return null;
    const people = territoryPopulations(population, sites.map((s) => s.city));
    let before: Map<string, number> | null = null;
    if (activeWhatIfs.length) {
      const base = sites.filter((s) => !s.whatIf);
      const basePeople = territoryPopulations(population, base.map((s) => s.city));
      before = new Map(base.map((s, i) => [s.key, basePeople[i]]));
    }
    return sites.map((site, i) => ({site, people: people[i], before: before?.get(site.key)})).sort((a, b) => b.people - a.people);
  }, [population, sites, activeWhatIfs]);

  // Pin tool: every city on the map, nearest first, coloured by how far it is (green near,
  // red from about 4,500 km), so a pin far from Canada turns every arc orange and red.
  const pinTargets = useMemo<PinDistance[]>(() => {
    if (!pin) return [];
    const list = mapCities.map(({city}) => ({id: city.id, name: city.name, km: distanceKm(pin, city), color: ''}));
    list.sort((a, b) => a.km - b.km);
    return list.map((d) => ({...d, color: distanceColor(d.km)}));
  }, [pin, mapCities]);
  const setPinMode = useCallback((on: boolean) => {
    setIsPinMode(on);
    setLocateError(false);
    if (on) setShowClosest(false);
    else setPin(null);
  }, []);
  const leavePinMode = useCallback(() => {
    setIsPinMode(false);
    setPin(null);
    setLocateError(false);
  }, []);
  const locate = useCallback(() => {
    setLocateError(false);
    if (!navigator.geolocation) {
      setLocateError(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPin({lat: pos.coords.latitude, lon: pos.coords.longitude});
        trackEvent('drop_pin', {method: 'location'});
      },
      () => setLocateError(true),
      {enableHighAccuracy: false, timeout: 8000, maximumAge: 600000},
    );
  }, []);

  // What the app shows, as a share page: drives the Share link and analytics page views.
  const shareEntry = useMemo(
    () =>
      shareEntryFor({
        teamId: route.kind === 'team' ? route.id : undefined,
        cityId: route.kind === 'city' ? route.id : undefined,
        league,
        showClosest,
      }),
    [route, league, showClosest],
  );
  useEffect(() => trackPageView(shareEntry.path, shareEntry.title), [shareEntry]);
  // Panels and team pages' SportsLogos.net list: fetch them once the page has settled.
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPanels();
      void loadSportsLogos();
    }, 1500);
    return () => window.clearTimeout(id);
  }, []);

  const selectedCityId =
    route.kind === 'city' ? route.id : route.kind === 'team' ? (TEAM_BY_ID[route.id]?.cityId ?? null) : null;

  const openCity = useCallback((id: string) => navigate({kind: 'city', id}), [navigate]);
  const openTeam = useCallback((id: string) => navigate({kind: 'team', id}), [navigate]);
  // A team opened from a city panel remembers the city, for the back chevron.
  const openTeamFromCity = useCallback((id: string) => navigate({kind: 'team', id, from: route.kind === 'city' ? route.id : undefined}), [navigate, route]);
  // On the map: with a league picked, a city with just one team in it opens straight to that team.
  const selectCityOnMap = useCallback(
    (id: string) => {
      const teams = league === 'all' ? [] : (mapCities.find((c) => c.city.id === id)?.teams ?? []);
      if (teams.length === 1) openTeam(teams[0].id);
      else openCity(id);
    },
    [league, mapCities, openCity, openTeam],
  );
  const closePanel = useCallback(() => navigate({kind: 'home'}), [navigate]);

  const isPanelOpen = route.kind !== 'home';

  const TeamPanel = panels?.TeamPanel ?? LazyTeamPanel;
  const CityPanel = panels?.CityPanel ?? LazyCityPanel;
  let panel = null;
  if (route.kind === 'team') {
    panel = (
      <TeamPanel
        key={route.id}
        teamId={route.id}
        backCityId={route.from}
        onOpenCity={openCity}
        onClose={closePanel}
      />
    );
  } else if (route.kind === 'city') {
    panel = (
      <CityPanel
        key={route.id}
        cityId={route.id}
        league={league}
        onOpenTeam={openTeamFromCity}
        onClose={closePanel}
      />
    );
  }

  const [viewportH, setViewportH] = useState(() => window.innerHeight);
  const [viewportW, setViewportW] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => {
      setViewportH(window.innerHeight);
      setViewportW(window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Phones: keep the map clear of whichever drawer is up (a city's panel, or the closest-team list).
  // The closest-team drawer hugs its contents (plus its handle and padding), up to 92% of the screen.
  const territorySheetH = territorySheetContentH ? Math.min(territorySheetContentH + TERRITORY_SHEET_CHROME, viewportH * 0.92) : viewportH * 0.45;
  const bottomInset = isDesktop ? 0 : isPanelOpen ? Math.round(viewportH * 0.62) : showClosest && isTerritorySheetOpen ? Math.round(territorySheetH) : 0;
  const rightInset = isDesktop && isPanelOpen ? PANEL_WIDTH + PANEL_GUTTER * 2 : 0;
  const routeKey = route.kind === 'home' ? 'home' : `${route.kind}:${route.id}`;
  // The panel can run to the top of the screen when it clears the centred controls pill.
  const panelTop = viewportW / 2 + PILL_HALF + PANEL_GUTTER < viewportW - PANEL_GUTTER - PANEL_WIDTH ? PANEL_GUTTER : CHROME_H;
  // A team page shows its own takeover; otherwise filtering to a one-team league shows that team's.
  const takeover = useMemo(
    () =>
      isPinMode || showClosest
        ? null
        : route.kind === 'team'
          ? takeoverFor(TEAM_BY_ID[route.id])
          : league === 'all'
            ? null
            : takeoverFor(soleCurrentTeam(league)),
    [route, league, isPinMode, showClosest],
  );

  const territoryListProps = {
    rows: territoryRows,
    total: population?.total ?? 1,
    whatIfs: whatIfOptions,
    whatIfOn,
    onWhatIfChange: (id: string, on: boolean) => {
      setWhatIfOn((ids) => (on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id)));
      trackEvent('toggle_layer', {layer: `whatif:${id}`, on});
    },
    onOpenCity: openCity,
  };

  return (
    <Theme theme={neutralTheme} mode={appearance}>
      <TrophyDefs />
      <main className="relative h-dvh overflow-hidden bg-body text-primary" aria-label="Map and details">
        <VisuallyHidden>
          <h1>Canadian Sports Atlas: an interactive map of Canadian professional sports teams</h1>
        </VisuallyHidden>
        <SportsMap
          cities={mapCities}
          selectedCityId={selectedCityId}
          onSelectCity={selectCityOnMap}
          bottomInset={bottomInset}
          rightInset={rightInset}
          topInset={CHROME_H - PANEL_GUTTER}
          takeover={takeover}
          isPinMode={isPinMode}
          pin={pin}
          pinTargets={pinTargets}
          onDropPin={(p) => {
          setPin(p);
          trackEvent('drop_pin', {method: 'tap'});
        }}
          showClosest={showClosest}
          territorySites={sites}
        />

        {showClosest && isDesktop && (
          // Same spot as the pin card: top left.
          <div className="pointer-events-none absolute" style={{left: 12, top: PANEL_GUTTER}}>
            <TerritoryCard {...territoryListProps} />
          </div>
        )}
        {showClosest && !isDesktop && !isTerritorySheetOpen && !isPanelOpen && (
          // The drawer was swiped away: a pill along the bottom brings it back.
          <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{bottom: 16}}>
            <Button
              className="glass pointer-events-auto rounded-full"
              variant="ghost"
              label="People nearest each team"
              icon={<Icon icon={ClosestIcon} />}
              onClick={() => setIsTerritorySheetOpen(true)}
            />
          </div>
        )}

        {isPinMode && (
          // Desktop: top-left corner. Phones: along the bottom (beside the zoom buttons, where they show).
          <div
            className="pointer-events-none absolute"
            style={isDesktop ? {left: 12, top: PANEL_GUTTER} : {left: isTouch ? 12 : 64, right: 12, bottom: bottomInset + 12, transition: 'bottom 200ms ease'}}>
            <PinCard
              distances={pinTargets}
              hasPin={pin !== null}
              onLocate={locate}
              locateError={locateError}
              onClear={() => setPin(null)}
              onOpenCity={openCity}
              isCompact={!isDesktop}
            />
          </div>
        )}


        {/* Floating controls, centred at the top: league picker and menu. */}
        <nav aria-label="Site" className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
          <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1">
            <LeagueSelect
              value={league}
              onChange={(l) => {
                setLeague(l);
                trackEvent('select_league', {league: l});
              }}
              isCompact={!isDesktop}
            />
            <MapToolToggles
              isPinMode={isPinMode}
              onPinModeChange={(on) => {
                setPinMode(on);
                trackEvent('toggle_layer', {layer: 'pin', on});
              }}
              showClosest={showClosest}
              onShowClosestChange={(on) => {
                setShowClosest(on);
                if (on) setIsTerritorySheetOpen(true);
                trackEvent('toggle_layer', {layer: 'closest', on});
                if (on) leavePinMode();
              }}
            />
            <SiteMenu
              appearance={appearance}
              onAppearanceChange={setAppearance}
              onOpenCredits={() => setIsCreditsOpen(true)}
              // A dropped pin isn't a share page, so that view shares its full address.
              shareUrl={pin ? window.location.href : SITE_URL + shareEntry.path}
              shareTitle={shareEntry.title}
              onShared={(method) => trackEvent('share', {method, content_type: shareEntry.kind, item_id: shareEntry.id})}
            />
          </div>
        </nav>

        {isDesktop && isPanelOpen && (
          <aside
            key={routeKey}
            aria-label="Details"
            className="glass-panel absolute overflow-y-auto overscroll-contain rounded-2xl p-4"
            style={{top: panelTop, right: PANEL_GUTTER, bottom: PANEL_GUTTER, width: PANEL_WIDTH, boxShadow: '0 1px 3px rgb(0 0 0 / 0.06)'}}>
            <Suspense fallback={<PanelSkeleton />}>{panel}</Suspense>
          </aside>
        )}
      </main>

      {!isDesktop && showClosest && (
        // Phones: the closest-team list is a drawer. Drag it between all of it, a third of the
        // screen and a peek of its title, or swipe it away (a pill brings it back). It steps aside
        // while a city is open.
        <BottomSheet
          label="People nearest each team"
          isOpen={isTerritorySheetOpen && !isPanelOpen}
          onOpenChange={setIsTerritorySheetOpen}
          hasScrim={false}
          // Fully open it shows everything (up to 92% of the screen); it also rests at a third of
          // the screen and at a peek of its title, like a map app's sheet.
          height="hug"
          snapPoints={['84px', 0.33]}>
          {/* The same header as a city's drawer: title and a close button. */}
          <div ref={measureTerritorySheet}>
            <PanelFrame title="People nearest each team" onClose={() => setIsTerritorySheetOpen(false)}>
              <TerritoryList {...territoryListProps} hasTitle={false} />
            </PanelFrame>
          </div>
        </BottomSheet>
      )}

      {!isDesktop && (
        <BottomSheet
          label={route.kind === 'team' ? 'Team overview' : 'City overview'}
          isOpen={isPanelOpen}
          onOpenChange={(open) => {
            if (!open) closePanel();
          }}
          hasScrim={false}
          height="capped"
          snapPoints={[0.3]}>
          <Suspense fallback={<PanelSkeleton />}>{panel}</Suspense>
        </BottomSheet>
      )}

      {hasOpenedCredits && (
        <Suspense fallback={null}>
          <CreditsDialog isOpen={isCreditsOpen} onOpenChange={setIsCreditsOpen} />
        </Suspense>
      )}
    </Theme>
  );
}
