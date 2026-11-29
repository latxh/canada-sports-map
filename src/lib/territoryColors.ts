import {voronoiPolygons, type Pt} from '../components/territories';
import {mercator} from './population';

type Rgb = [number, number, number];

/**
 * How different two neighbouring territories must look (visibleDifference: OKLab distance, with
 * lightness at half weight, between their colours as light mode draws them, a 30% tint over
 * white; dark mode's stronger tint spreads them further). Two reds measure about 0.01, two
 * blues 0.015, red beside orange about 0.05, clearly different hues 0.06 and up: 0.04 parts
 * same-hue neighbours (Cavalry FC's red beside Vancouver FC's) but lets the Flames' red sit by
 * the Oilers' orange.
 */
export const MIN_NEIGHBOUR_DIFFERENCE = 0.04;

/** How different two territory colours look on the map (see MIN_NEIGHBOUR_DIFFERENCE). */
export function visibleDifference(a: Rgb, b: Rgb): number {
  return labGap(oklab(tint(a)), oklab(tint(b)));
}

/**
 * Distance in OKLab with lightness counted at half weight: two shades of one hue (a red beside a
 * pale pink) read as one team's colour on the map, so hue and colourfulness have to differ.
 */
const labGap = (a: [number, number, number], b: [number, number, number]) => Math.hypot((a[0] - b[0]) * 0.5, a[1] - b[1], a[2] - b[2]);

/** A territory colour as light mode draws it: 30% over white. */
const tint = (c: Rgb): Rgb => [c[0] * 0.3 + 255 * 0.7, c[1] * 0.3 + 255 * 0.7, c[2] * 0.3 + 255 * 0.7];

/** Canada, roughly: a shared border only counts if part of it lies in here. */
const CANADA = {lat0: 41.6, lat1: 72, lon0: -141, lon1: -52};

/**
 * Colours for the closest-team territories so that neighbours don't blend. Each site has a list
 * of options with costs (siteColorCandidates: its usual colour free, then its other team colours,
 * a darker or lighter shade, greys last), scaled by the site's `weight` (big markets weigh more);
 * this picks the cheapest combination in which every pair of neighbours stands apart. Sites
 * earlier in the list are tried first, so on a tie they keep their usual colours. A depth-first search with pruning: a view has at most
 * about 20 territories with a handful of options each, and borders are sparse.
 *
 * If no combination works (or the search runs long), the best one found so far wins, else the
 * one with the fewest clashing borders.
 *
 * `candidates[i]` is site i's options. Returns one colour per site.
 */
export function territoryColors(sites: {lat: number; lon: number; weight?: number}[], candidates: {rgb: Rgb; cost: number}[][]): Rgb[] {
  const n = sites.length;
  const neighbours = voronoiNeighbours(sites).map((set) => [...set]);
  const pick = new Array<number>(n).fill(0);
  let best: number[] | null = null;
  let bestCost = Infinity;
  let steps = 0;
  // Each option's colour as drawn, in OKLab, worked out once (the search compares them a lot).
  const lab = candidates.map((opts) => opts.map((o) => oklab(tint(o.rgb))));
  const apart = (i: number, k: number, j: number, l: number) => {
    const a = lab[i][k];
    const b = lab[j][l];
    return labGap(a, b) >= MIN_NEIGHBOUR_DIFFERENCE;
  };
  // Site i (all sites before it already chosen) can take option k: it stands apart from its
  // chosen neighbours, and every neighbour still to choose has some option left (forward check).
  const fits = (i: number, k: number) =>
    neighbours[i].every((j) => (j < i ? apart(i, k, j, pick[j]) : candidates[j].some((_, l) => apart(i, k, j, l) && neighbours[j].every((m) => m >= i || apart(j, l, m, pick[m])))));
  const search = (i: number, cost: number) => {
    if (cost >= bestCost || ++steps > 50_000) return;
    if (i === n) {
      best = pick.slice();
      bestCost = cost;
      return;
    }
    candidates[i].forEach((opt, k) => {
      if (!fits(i, k)) return;
      pick[i] = k;
      search(i + 1, cost + opt.cost * (sites[i].weight ?? 1));
    });
  };
  search(0, 0);
  const chosen = best ?? fewestClashes(neighbours, candidates);
  return chosen.map((k, i) => candidates[i][k].rgb);
}

/** Fallback: start on everyone's usual colour and keep moving the site that clears the most clashes. */
function fewestClashes(neighbours: number[][], candidates: {rgb: Rgb; cost: number}[][]): number[] {
  const pick = candidates.map(() => 0);
  const clashes = (i: number, k: number) => neighbours[i].filter((j) => visibleDifference(candidates[i][k].rgb, candidates[j][pick[j]].rgb) < MIN_NEIGHBOUR_DIFFERENCE).length;
  for (let round = 0; round < candidates.length * 4; round++) {
    let move: [number, number, number] | null = null; // site, option, clashes cleared
    candidates.forEach((opts, i) => {
      const now = clashes(i, pick[i]);
      opts.forEach((_, k) => {
        const gain = now - clashes(i, k);
        if (gain > 0 && (!move || gain > move[2])) move = [i, k, gain];
      });
    });
    if (!move) break;
    pick[move[0]] = move[1];
  }
  return pick;
}

/** Which sites' territories share a border inside Canada (Voronoi cells in Mercator, as the map draws them). */
export function voronoiNeighbours(sites: {lat: number; lon: number}[]): Set<number>[] {
  const pts = sites.map((s) => mercator(s.lat, s.lon) as Pt);
  const out = sites.map(() => new Set<number>());
  if (pts.length < 2) return out;
  const [bx0, by0] = mercator(CANADA.lat0, CANADA.lon0);
  const [bx1, by1] = mercator(CANADA.lat1, CANADA.lon1);
  // Cells must reach across all of Canada (not just the sites' own box), or a border between
  // regionally clustered sites could be cut off before the Canada test below sees it.
  const xs = [...pts.map((p) => p[0]), bx0, bx1];
  const ys = [...pts.map((p) => p[1]), by0, by1];
  const {cells} = voronoiPolygons(pts, [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ]);
  const inCanada = ([x, y]: Pt) => x >= bx0 && x <= bx1 && y >= by0 && y <= by1;
  const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  cells.forEach((cell, i) => {
    if (!cell) return;
    for (let k = 0; k < cell.length; k++) {
      const a = cell[k];
      const b = cell[(k + 1) % cell.length];
      // Sample the edge: whichever other site is as near as site i along it is across the border.
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const m: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (!inCanada(m)) continue;
        const di = d2(m, pts[i]);
        let best = -1;
        let bestD = Infinity;
        pts.forEach((p, j) => {
          if (j === i) return;
          const d = d2(m, p);
          if (d < bestD) {
            bestD = d;
            best = j;
          }
        });
        if (best >= 0 && Math.abs(bestD - di) <= 1e-9 + di * 1e-6) {
          out[i].add(best);
          out[best].add(i);
        }
      }
    }
  });
  return out;
}

/** Perceptual distance between two sRGB colours (Euclidean in OKLab). */
export function colorDifference(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

function oklab([r, g, b]: Rgb): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
