#!/usr/bin/env python3
"""
Build src/data/geo/population.json: where Canadians live, as about 22,000 weighted points,
for the closest-team view's population counts.

Source: Kontur Population (400 m H3 hexagons), Canada, 2023-11-01 release, CC BY 4.0:
https://data.humdata.org/dataset/kontur-population-canada
(the file: kontur_population_CA_20231101.gpkg.gz, about 46 MB; gunzip it first).

The ~600,000 hexagons are merged into an adaptive grid: 0.25° cells, split to 0.05° where a
cell holds more than 10,000 people and to 0.01° where a 0.05° cell holds more than 40,000, so
cities keep fine detail (a territory border through a suburb still splits it properly) and
the empty north costs almost nothing. Each point is its cell's population-weighted centre.
Checked against the full hexagons for the CFL's nine territories: within about 4,000 people.

Output: {"source", "date", "total", "points"}, where `points` is a flat list of
[dLat, dLon, people] triples in thousandths of a degree, sorted and delta-encoded (each
point's lat/lon is relative to the one before it; the first is absolute).

    python3 scripts/build-population.py /path/to/kontur_population_CA_20231101.gpkg
"""
import json
import math
import sqlite3
import struct
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'src/data/geo/population.json'
LEVELS = (0.25, 0.05, 0.01)
SPLIT_ABOVE = (10_000, 40_000)
R = 6378137.0  # Web Mercator (EPSG:3857) sphere radius


def hex_centres(path):
    db = sqlite3.connect(path)
    for geom, pop in db.execute('select geom, population from population'):
        if not pop:
            continue
        # GeoPackage binary: 8-byte header + an envelope whose size the flags give, then WKB.
        envelope = (geom[3] >> 1) & 7
        wkb = geom[8 + [0, 32, 48, 48, 64][envelope]:]
        order = '<' if wkb[0] == 1 else '>'
        (kind,) = struct.unpack(order + 'I', wkb[1:5])
        if kind == 6:  # a MultiPolygon: use its first polygon
            wkb = wkb[9:]
            order = '<' if wkb[0] == 1 else '>'
        (n,) = struct.unpack(order + 'I', wkb[9:13])
        xy = struct.unpack(order + '%dd' % (2 * n), wkb[13:13 + 16 * n])
        x = sum(xy[0:2 * n - 2:2]) / (n - 1)
        y = sum(xy[1:2 * n - 2:2]) / (n - 1)
        lon = math.degrees(x / R)
        lat = math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2)
        yield lat, lon, pop


def merge(points, level=0):
    cells = {}
    for p in points:
        g = LEVELS[level]
        cells.setdefault((math.floor(p[0] / g), math.floor(p[1] / g)), []).append(p)
    for ps in cells.values():
        total = sum(p[2] for p in ps)
        if total <= 0:
            continue
        if level + 1 < len(LEVELS) and total > SPLIT_ABOVE[level]:
            yield from merge(ps, level + 1)
        else:
            yield (sum(p[0] * p[2] for p in ps) / total, sum(p[1] * p[2] for p in ps) / total, total)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    hexes = list(hex_centres(sys.argv[1]))
    cells = sorted((round(lat * 1000), round(lon * 1000), round(pop)) for lat, lon, pop in merge(hexes))
    cells = [c for c in cells if c[2] > 0]
    flat, plat, plon = [], 0, 0
    for lat, lon, pop in cells:
        flat += [lat - plat, lon - plon, pop]
        plat, plon = lat, lon
    out = {
        'source': 'Kontur Population: Canada, 400 m H3 hexagons (2023-11-01), CC BY 4.0',
        'date': '2023-11-01',
        'total': sum(c[2] for c in cells),
        'points': flat,
    }
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(f'{len(hexes):,} hexagons → {len(cells):,} points, {out["total"]:,} people → {OUT}')


if __name__ == '__main__':
    main()
