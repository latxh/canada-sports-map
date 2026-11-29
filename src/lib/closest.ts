import {compareTeams, type City, type LeagueFilter, type Team} from '../data';
import {CITY_BY_ID} from '../data';
import type {WhatIfTeam} from '../data/whatIf';
import {siteColor} from '../components/DitherLayer';
import {latestEra} from './venues';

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

/** Every city's territory (owned by its top current team, league order), then the switched-on what-ifs. */
export function territorySites(cities: {city: City; teams: Team[]}[], league: LeagueFilter, whatIfs: WhatIfTeam[] = []): TerritorySite[] {
  const real = cities.flatMap(({city, teams}): TerritorySite[] => {
    const active = teams.filter((t) => t.status === 'current').sort(compareTeams);
    if (!active.length) return [];
    const team = active[0];
    return [{key: city.id, city, name: league === 'all' ? city.name : team.name, rgb: siteColor(latestEra(team).colors), team, count: active.length}];
  });
  const taken = new Set(real.map((s) => s.city.id));
  const extra = whatIfs.flatMap((w): TerritorySite[] => {
    const city = CITY_BY_ID[w.cityId];
    if (!city || taken.has(city.id)) return [];
    return [{key: `whatif:${w.id}`, city, name: w.name, rgb: siteColor(w.colors), count: 0, whatIf: w}];
  });
  return [...real, ...extra];
}
