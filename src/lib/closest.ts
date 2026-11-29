import {compareTeams, type City, type LeagueFilter, type Team} from '../data';
import {CITY_BY_ID} from '../data';
import type {WhatIfTeam} from '../data/whatIf';
import {hslToRgb, siteColorCandidates} from '../components/DitherLayer';
import {territoryColors} from './territoryColors';
import {latestEra} from './venues';

/**
 * A what-if's last resort when none of its own colours stands apart from every real team around
 * it (it can't recolour them): a wheel of hues at three lightnesses, then greys.
 */
const WHAT_IF_FALLBACKS = [
  ...[0.5, 0.32, 0.7].flatMap((l, row) => Array.from({length: 18}, (_, k) => ({rgb: hslToRgb(k * 20, 0.65, l), cost: 8 + row}))),
  ...[0.25, 0.5, 0.75].map((l) => ({rgb: hslToRgb(0, 0, l), cost: 11})),
];

/**
 * Teams that always keep their usual territory colour, because it's the one fans know them by
 * even where the data lists another first (Cavalry FC: red, though its first colour is a dark
 * green). Their neighbours give way instead.
 */
const HOLDS_COLOUR = new Set(['cavalry-fc']);

/** One territory in the closest-team view: a city with a current team, or a what-if team. */
export interface TerritorySite {
  key: string;
  city: City;
  /** What the territory is called: the team in a league view, the city across all leagues. */
  name: string;
  rgb: [number, number, number];
  /** The city's top current team (real sites). */
  team?: Team;
  /** Current teams in the city (real sites). */
  count: number;
  whatIf?: WhatIfTeam;
}

/** Every city's territory (owned by its top current team, league order), then the switched-on what-ifs, each with a colour that stands apart from its neighbours'. */
export function territorySites(cities: {city: City; teams: Team[]}[], league: LeagueFilter, whatIfs: WhatIfTeam[] = []): TerritorySite[] {
  const real = cities.flatMap(({city, teams}): TerritorySite[] => {
    const active = teams.filter((t) => t.status === 'current').sort(compareTeams);
    if (!active.length) return [];
    const team = active[0];
    return [{key: city.id, city, name: league === 'all' ? city.name : team.name, rgb: [0, 0, 0], team, count: active.length}];
  });
  const taken = new Set(real.map((s) => s.city.id));
  const extra = whatIfs.flatMap((w): TerritorySite[] => {
    const city = CITY_BY_ID[w.cityId];
    if (!city || taken.has(city.id)) return [];
    return [{key: `whatif:${w.id}`, city, name: w.name, rgb: [0, 0, 0], count: 0, whatIf: w}];
  });
  const sites = [...real, ...extra];
  // Team colours, but never one that blends into a neighbour's. Real teams are coloured on their
  // own first and then held, so switching a what-if on never recolours them.
  // A what-if swaps its own greys for a wheel of stock colours, so it always finds one that
  // stands out (it can't recolour the real teams around it) and rarely ends up grey.
  const options = (s: TerritorySite) => {
    if (s.whatIf) return [...siteColorCandidates(s.whatIf.colors).filter((o) => o.cost < 6), ...WHAT_IF_FALLBACKS];
    const own = siteColorCandidates(latestEra(s.team!).colors);
    return HOLDS_COLOUR.has(s.team!.id) ? own.slice(0, 1) : own;
  };
  // A big market giving up its colour costs more than a small one doing so.
  const placed = (s: TerritorySite) => ({lat: s.city.lat, lon: s.city.lon, weight: s.whatIf ? 1 : s.city.rank === 1 ? 4 : s.city.rank === 2 ? 2 : 1});
  const realColors = territoryColors(real.map(placed), real.map(options));
  const colors = extra.length
    ? territoryColors(
        sites.map(placed),
        [...realColors.map((rgb) => [{rgb, cost: 0}]), ...extra.map(options)],
      )
    : realColors;
  return sites.map((s, i) => ({...s, rgb: colors[i]}));
}
