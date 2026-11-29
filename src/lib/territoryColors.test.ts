import {describe, expect, it} from 'vitest';
import {citiesWithTeams, LEAGUE_ORDER} from '../data';
import {whatIfTeams} from '../data/whatIf';
import {territorySites} from './closest';
import {colorDifference, MIN_NEIGHBOUR_DIFFERENCE, visibleDifference, voronoiNeighbours} from './territoryColors';

describe('territory colours', () => {
  it('keep every pair of neighbouring territories apart, in every league view, with and without what-ifs', () => {
    for (const league of ['all', ...LEAGUE_ORDER] as const) {
      for (const whatIfs of [[], whatIfTeams(league)]) {
        const sites = territorySites(citiesWithTeams(league), league, whatIfs);
        const neighbours = voronoiNeighbours(sites.map((s) => s.city));
        sites.forEach((s, i) =>
          neighbours[i].forEach((j) => {
            const gap = visibleDifference(s.rgb, sites[j].rgb);
            expect(gap, `${league}: ${s.name} vs ${sites[j].name}`).toBeGreaterThanOrEqual(MIN_NEIGHBOUR_DIFFERENCE);
          }),
        );
      }
    }
  });

  it('CPL: Cavalry FC keeps its red; Vancouver FC takes its black (charcoal)', () => {
    const sites = territorySites(citiesWithTeams('CPL'), 'CPL');
    const by = Object.fromEntries(sites.map((s) => [s.team!.name, s.rgb]));
    expect(by['Cavalry FC']).toEqual([200, 16, 46]);
    const [r, g, b] = by['Vancouver FC'];
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(10);
    expect(colorDifference(by['Cavalry FC'], by['Vancouver FC'])).toBeGreaterThan(0.2);
  });

  it('a what-if never changes a real team’s colour', () => {
    for (const league of LEAGUE_ORDER) {
      const before = territorySites(citiesWithTeams(league), league);
      const after = territorySites(citiesWithTeams(league), league, whatIfTeams(league));
      before.forEach((s, i) => expect(after[i].rgb).toEqual(s.rgb));
    }
  });
});
