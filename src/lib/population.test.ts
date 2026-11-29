import {describe, expect, it} from 'vitest';
import file from '../data/geo/population.json';
import {citiesWithTeams, LEAGUE_ORDER} from '../data';
import {PROPOSED_TEAMS, whatIfTeams} from '../data/whatIf';
import {territorySites} from './closest';
import {decodePopulation, formatPeople, territoryPopulations} from './population';

const grid = decodePopulation(file as unknown as Parameters<typeof decodePopulation>[0]);
const people = (league: Parameters<typeof citiesWithTeams>[0], whatIfIds: string[] = []) => {
  const sites = territorySites(citiesWithTeams(league), league, whatIfTeams(league).filter((w) => whatIfIds.includes(w.id)));
  const counts = territoryPopulations(grid, sites.map((s) => s.city));
  return Object.fromEntries(sites.map((s, i) => [s.key, counts[i]]));
};

describe('population', () => {
  it('decodes every point, and the points add up to the stated total', () => {
    expect(grid.pop.length).toBeGreaterThan(10_000);
    expect(grid.pop.reduce((a, b) => a + b, 0)).toBe(grid.total);
    expect(grid.total).toBeGreaterThan(36e6);
    expect(grid.total).toBeLessThan(42e6);
  });

  it('counts everyone exactly once in every league view', () => {
    for (const league of ['all', ...LEAGUE_ORDER] as const) {
      const counts = Object.values(people(league));
      if (!counts.length) continue;
      expect(counts.reduce((a, b) => a + b, 0)).toBe(grid.total);
    }
  });

  it('puts the CFL territories in a plausible order', () => {
    const cfl = people('CFL');
    // Montréal's territory (all of Quebec and the Maritimes) is the biggest; Regina's the smallest.
    const ranked = Object.entries(cfl).sort((a, b) => b[1] - a[1]).map(([key]) => key);
    expect(ranked[0]).toBe('montreal');
    expect(ranked.at(-1)).toBe('regina');
  });

  it('a what-if team takes people only from its neighbours', () => {
    const before = people('CFL');
    const after = people('CFL', ['cfl-quebec-city', 'cfl-atlantic-schooners']);
    expect(after['whatif:cfl-quebec-city']).toBeGreaterThan(500_000);
    expect(after['whatif:cfl-atlantic-schooners']).toBeGreaterThan(500_000);
    expect(after.montreal).toBeLessThan(before.montreal);
    expect(after.vancouver).toBe(before.vancouver);
  });

  it('every proposed team names a city and a league that exist', () => {
    for (const w of PROPOSED_TEAMS) expect(whatIfTeams(w.league).map((x) => x.id)).toContain(w.id);
  });

  it('formats counts', () => {
    expect(formatPeople(10_761_000)).toBe('10.8M');
    expect(formatPeople(1_284_000)).toBe('1.28M');
    expect(formatPeople(865_400)).toBe('865K');
    expect(formatPeople(4_200)).toBe('4,200');
  });
});
