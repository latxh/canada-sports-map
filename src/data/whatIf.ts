import {CITY_BY_ID, TEAMS, compareTeams, type LeagueFilter, type LeagueId} from './index';

/**
 * Teams that aren't playing, for the closest-team view's "What if…" switches: each adds a
 * territory so you can see whose fans it would take.
 *
 * Two kinds:
 * - proposed: clubs that have been floated but never played (curated below);
 * - returning: a league's former teams in cities it has since left (derived from the data).
 */
export interface WhatIfTeam {
  /** Stable id, used in the URL (`?whatif=`). */
  id: string;
  league: LeagueId;
  cityId: string;
  name: string;
  /** For the territory's colour (siteColor picks the most colourful). */
  colors: string[];
  kind: 'proposed' | 'returning';
  /** A returning team's own entry. */
  teamId?: string;
}

/**
 * Proposed clubs. Colours here are only for the map (neither club has settled colours): the
 * first is the usual one, the rest are fallbacks if a neighbour's territory is too alike.
 * - Québec City: the CFL has named it its next expansion market; a team is conditional on a
 *   stadium (Stade TELUS–Université Laval would be the stopgap).
 * - Atlantic Schooners: the 2018–19 bid for a Halifax-area team (a stadium at Shannon Park,
 *   Dartmouth), named after the 1980s expansion team that never played.
 */
export const PROPOSED_TEAMS: WhatIfTeam[] = [
  {id: 'cfl-quebec-city', league: 'CFL', cityId: 'quebec-city', name: 'Québec City', colors: ['#7d3cc8', '#e0a526', '#2e9e44', '#c62828'], kind: 'proposed'},
  {id: 'cfl-atlantic-schooners', league: 'CFL', cityId: 'halifax', name: 'Atlantic Schooners', colors: ['#0f9d8a', '#1d4e89', '#e0a526', '#c62828'], kind: 'proposed'},
];

/** The what-ifs for a league: its proposed clubs, then its former teams in cities it has left. */
export function whatIfTeams(league: LeagueFilter): WhatIfTeam[] {
  if (league === 'all') return [];
  const inLeague = TEAMS.filter((t) => t.league === league);
  const playing = new Set(inLeague.filter((t) => t.status === 'current').map((t) => t.cityId));
  const proposed = PROPOSED_TEAMS.filter((w) => w.league === league && !playing.has(w.cityId));
  // The latest former team in each city the league has left.
  const latest = new Map<string, (typeof inLeague)[number]>();
  for (const t of inLeague.filter((t) => t.status !== 'current' && !playing.has(t.cityId)).sort(compareTeams)) {
    if (!latest.has(t.cityId)) latest.set(t.cityId, t);
  }
  const returning: WhatIfTeam[] = [...latest.values()]
    .filter((t) => !proposed.some((p) => p.cityId === t.cityId) && CITY_BY_ID[t.cityId])
    .map((t) => ({
      id: t.id,
      league,
      cityId: t.cityId,
      name: t.name.replace(/\s*\(.*\)$/, ''),
      colors: t.identity[t.identity.length - 1].colors,
      kind: 'returning' as const,
      teamId: t.id,
    }));
  return [...proposed, ...returning];
}
