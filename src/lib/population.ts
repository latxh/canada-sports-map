/**
 * Population for the closest-team view: how many people live nearer each territory's city than
 * any other. The points (about 22,000, from Kontur's 400 m population grid: see
 * scripts/build-population.py) load as a separate chunk the first time the view opens.
 *
 * "Nearest" is measured exactly as the map draws territories: straight lines on the Web
 * Mercator map, so every point is counted for the territory it sits in on screen.
 */

export interface PopulationGrid {
  /** Web Mercator x (radians of longitude) and y, per point. */
  x: Float64Array;
  y: Float64Array;
  pop: Float64Array;
  total: number;
  source: string;
}

interface PopulationFile {
  source: string;
  total: number;
  /** [dLat, dLon, people] triples in thousandths of a degree, delta-encoded. */
  points: number[];
}

export function decodePopulation(file: PopulationFile): PopulationGrid {
  const n = file.points.length / 3;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const pop = new Float64Array(n);
  let lat = 0;
  let lon = 0;
  for (let i = 0; i < n; i++) {
    lat += file.points[i * 3];
    lon += file.points[i * 3 + 1];
    [x[i], y[i]] = mercator(lat / 1000, lon / 1000);
    pop[i] = file.points[i * 3 + 2];
  }
  return {x, y, pop, total: file.total, source: file.source};
}

let gridPromise: Promise<PopulationGrid> | null = null;
export function loadPopulation(): Promise<PopulationGrid> {
  gridPromise ??= import('../data/geo/population.json').then((mod) => decodePopulation(mod.default as unknown as PopulationFile));
  return gridPromise;
}

export function mercator(lat: number, lon: number): [number, number] {
  const toRad = Math.PI / 180;
  return [lon * toRad, Math.log(Math.tan(Math.PI / 4 + (lat * toRad) / 2))];
}

/** People nearest each site (index-aligned with `sites`). */
export function territoryPopulations(grid: PopulationGrid, sites: {lat: number; lon: number}[]): number[] {
  const totals = sites.map(() => 0);
  if (!sites.length) return totals;
  const sx = new Float64Array(sites.length);
  const sy = new Float64Array(sites.length);
  sites.forEach((s, i) => ([sx[i], sy[i]] = mercator(s.lat, s.lon)));
  const {x, y, pop} = grid;
  for (let i = 0; i < pop.length; i++) {
    let best = 0;
    let bestD = Infinity;
    for (let j = 0; j < sx.length; j++) {
      const dx = sx[j] - x[i];
      const dy = sy[j] - y[i];
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    totals[best] += pop[i];
  }
  return totals;
}

/** 10.8M, 865K, 4,200. */
export function formatPeople(n: number): string {
  if (n >= 9.95e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`;
  return Math.round(n).toLocaleString('en-CA');
}
