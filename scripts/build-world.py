"""Regenerate data/world.json: country outlines and capital points for the map.

Source: Natural Earth 1:110m admin-0 countries and 1:110m populated places,
public domain. The files are downloaded to a temporary directory, projected to
an equirectangular frame, simplified, and written as one JSON file the page
fetches at runtime. No runtime dependency, no build step for serving.

    python3 scripts/build-world.py
"""
import json
import math
import pathlib
import tempfile
import urllib.request

BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
FILES = {
    'countries': 'ne_110m_admin_0_countries.geojson',
    'places': 'ne_110m_populated_places_simple.geojson',
}

W, H = 1000.0, 420.0
LAT_TOP, LAT_BOT = 84.0, -58.0
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data/world.json'


def px(lon, lat):
    x = (lon + 180.0) * W / 360.0
    y = (LAT_TOP - max(LAT_BOT, min(LAT_TOP, lat))) * H / (LAT_TOP - LAT_BOT)
    return round(x, 1), round(y, 1)


def ring_area(points):
    total = 0.0
    for i in range(len(points)):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % len(points)]
        total += x1 * y2 - x2 * y1
    return abs(total) / 2.0


def simplify(points, tolerance=0.45):
    out = []
    for point in points:
        if not out or math.dist(point, out[-1]) >= tolerance:
            out.append(point)
    if len(out) > 3 and math.dist(out[0], out[-1]) < tolerance:
        out.pop()
    return out


def rings(geometry):
    if geometry['type'] == 'Polygon':
        return [geometry['coordinates'][0]]
    return [polygon[0] for polygon in geometry['coordinates']]


def fetch(name):
    url = f'{BASE}/{name}'
    with urllib.request.urlopen(url, timeout=120) as response:
        return json.loads(response.read().decode('utf-8'))


def main():
    countries = fetch(FILES['countries'])
    places = fetch(FILES['places'])

    shapes = []
    for feature in countries['features']:
        props = feature['properties']
        iso = props.get('ISO_A2_EH') or props.get('ISO_A2')
        if not iso or iso == '-99':
            continue
        parts = []
        for ring in rings(feature['geometry']):
            points = simplify([px(lon, lat) for lon, lat in ring])
            if len(points) < 4 or ring_area(points) < 0.6:
                continue
            parts.append('M' + ' '.join(f'{x} {y}' for x, y in points) + 'Z')
        if parts:
            shapes.append({'iso': iso, 'name': props.get('NAME', ''), 'd': ''.join(parts)})

    capitals = []
    for feature in places['features']:
        props = feature['properties']
        if props.get('featurecla') not in ('Admin-0 capital', 'Admin-0 capital alt'):
            continue
        iso = props.get('iso_a2')
        if not iso or iso == '-99':
            continue
        lon, lat = feature['geometry']['coordinates'][:2]
        x, y = px(lon, lat)
        rank = (0 if props.get('featurecla') == 'Admin-0 capital' else 1, -(props.get('pop_max') or 0))
        capitals.append((rank, {'iso': iso, 'city': props.get('name', ''), 'x': x, 'y': y}))

    # One capital per country: the primary capital, and the largest one where a
    # country lists several.
    capitals.sort(key=lambda pair: pair[0])
    seen, unique = set(), []
    for _rank, capital in capitals:
        if capital['iso'] in seen:
            continue
        seen.add(capital['iso'])
        unique.append(capital)

    payload = {
        'source': {
            'name': 'Natural Earth',
            'url': 'https://www.naturalearthdata.com/',
            'detail': '1:110m admin-0 countries and populated places',
            'licence': 'Public domain',
        },
        'projection': {'kind': 'equirectangular', 'width': W, 'height': H, 'latTop': LAT_TOP, 'latBottom': LAT_BOT},
        'countries': shapes,
        'capitals': unique,
    }
    OUT.write_text(json.dumps(payload, separators=(',', ':')))
    print(f'{len(shapes)} countries, {len(unique)} capitals, {OUT.stat().st_size} bytes -> {OUT}')


if __name__ == '__main__':
    main()
