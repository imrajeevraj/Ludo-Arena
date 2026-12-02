"""Validate the supplied radial board references and emit the compact app input."""

import argparse
import json
import math
import re
from pathlib import Path
from xml.etree import ElementTree

from shapely.geometry import Polygon
from shapely.ops import unary_union


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'src/app/core/engine/radial-reference.generated.ts'
TOLERANCE = 1e-7


def polygon_points(element):
    return [list(map(float, pair.split(','))) for pair in element.attrib['points'].split()]


def rotation(element):
    return float(re.fullmatch(r'rotate\(([-.\d]+)\)', element.attrib['transform'])[1])


def rotate(point, degrees):
    angle = math.radians(degrees)
    x, y = point
    return [x * math.cos(angle) - y * math.sin(angle), x * math.sin(angle) + y * math.cos(angle)]


def center(element):
    return [float(element.attrib[key]) for key in ('cx', 'cy')]


def extract(reference):
    count = reference['playerCount']
    svg = ElementTree.parse(ROOT / f'ludo-{count}-player-board.svg').getroot()
    for element in svg.iter():
        element.tag = element.tag.split('}')[-1]
    colors = [seat['color'] for seat in reference['seats']]
    sector = reference['track'][:13]
    cells = {cell['id']: cell for cell in reference['track']}
    assert len(cells) == len(reference['track']) == count * 13
    track = [cell['id'] for cell in reference['track']]
    angle = 360 / count
    base_arm = svg.find(f"./g[@id='arm-{colors[0]}']")
    base_yard = svg.find(f"./g[@id='yard-{colors[0]}']")
    base_angle = rotation(base_arm)
    outline, *polygons = svg.findall('polygon')
    hub = polygons[-1]
    outer = Polygon(polygon_points(outline))
    yards = polygons[:count]
    home_sections = polygons[count + 1:-1]
    assert len(home_sections) == count
    tessellation = [Polygon(polygon_points(polygon)) for polygon in [*yards, *home_sections, hub]]
    all_cells = {}
    first_seat = reference['seats'][0]

    for index, seat in enumerate(reference['seats']):
        color = seat['color']
        arm = svg.find(f"./g[@id='arm-{color}']")
        yard = svg.find(f"./g[@id='yard-{color}']")
        assert abs(rotation(arm) - base_angle - index * angle) < TOLERANCE
        assert abs(rotation(yard) - index * angle) < TOLERANCE
        rects = arm.findall('rect')
        assert len(rects) == 18
        for slot in range(1, 5):
            base = base_yard.find(f"./circle[@id='{colors[0]}-yard-slot-{slot}']")
            target = yard.find(f"./circle[@id='{color}-yard-slot-{slot}']")
            assert center(base) == center(target) and base.attrib['r'] == target.attrib['r']
        inset = polygon_points(base_yard.find('polygon'))
        assert polygon_points(yard.find('polygon')) == inset
        assert yards[index].get('fill') == home_sections[index].get('fill')
        for shapes in (yards, home_sections):
            expected_shape = Polygon([rotate(point, index * angle) for point in polygon_points(shapes[0])])
            assert expected_shape.symmetric_difference(Polygon(polygon_points(shapes[index]))).area < TOLERANCE
        finish = svg.find(f"./circle[@id='{color}-finish']")
        assert math.dist(center(finish), seat['homeCenters'][-1]) < TOLERANCE
        for row in range(6):
            for column in range(3):
                cell = rects[row * 3 + column]
                cell_id = f'{color}-r{row}-c{column}'
                assert cell.get('id') == cell_id
                assert float(cell.get('width')) == float(cell.get('height')) == 1
                x, y = [float(cell.attrib[key]) for key in ('x', 'y')]
                expected = rotate((x + .5, y + .5), rotation(arm))
                if cell_id in cells:
                    assert math.dist(cells[cell_id]['center'], expected) < TOLERANCE
                else:
                    home_index = seat['homeLane'].index(cell_id)
                    assert math.dist(seat['homeCenters'][home_index], expected) < TOLERANCE
                shape = Polygon([rotate(point, rotation(arm)) for point in
                                 ((x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1))])
                all_cells[cell_id] = shape
                tessellation.append(shape)
        entry, start = seat['entryIndex'], seat['startIndex']
        assert track[entry] == color + '-r0-c1' and track[start] == color + '-r1-c2'
        assert start == first_seat['startIndex'] + index * 13 and entry == first_seat['entryIndex'] + index * 13
        assert seat['sharedRoute'] == [track[(start + step) % len(track)] for step in range(len(track) - 1)]
        assert sum(cell['safe'] for cell in reference['track'][index * 13:(index + 1) * 13]) == 2
        assert {cell['id'] for cell in reference['track'][index * 13:(index + 1) * 13] if cell['safe']} == {
            color + '-r1-c2', color + '-r2-c0'
        }
        assert len(arm.findall('path')) == 1 and len(arm.findall('polygon')) == 2

    assert all(all_cells[earlier].distance(all_cells[later]) < TOLERANCE
               for earlier, later in zip(track, track[1:] + track[:1]))
    covered = unary_union(tessellation)
    assert outer.symmetric_difference(covered).area < TOLERANCE
    assert sum(shape.area for shape in tessellation) - covered.area < TOLERANCE
    badge = base_yard.find('rect')
    return {
        'viewSize': float(svg.attrib['viewBox'].split()[2]),
        'armAngle': base_angle,
        'armTop': float(base_arm.find('rect').get('y')),
        'colors': colors,
        'palette': [polygon.get('fill') for polygon in polygons[:count]],
        'sector': [{'row': int(cell['id'][-4]), 'column': int(cell['id'][-1]), 'safe': cell['safe']} for cell in sector],
        'start': first_seat['startIndex'],
        'entry': first_seat['entryIndex'],
        'outline': polygon_points(outline),
        'yard': polygon_points(polygons[0]),
        'yardInset': polygon_points(base_yard.find('polygon')),
        'yardSlots': [center(base_yard.find(f"./circle[@id='{colors[0]}-yard-slot-{slot}']")) for slot in range(1, 5)],
        'yardSlotRadius': float(base_yard.find('circle').get('r')),
        'yardBadge': [float(badge.attrib[key]) for key in ('x', 'y', 'width', 'height')],
        'finish': first_seat['homeCenters'][-1],
        'home': polygon_points(home_sections[0]),
        'hub': polygon_points(hub),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    references = json.loads((ROOT / 'ludo-board-geometry.json').read_text(encoding='utf-8-sig'))
    geometry = {ref['playerCount']: extract(ref) for ref in references}
    result = ('// Generated by scripts/verify-arena-references.py from the supplied SVGs and JSON.\n'
              'export const RADIAL_REFERENCE = ' + json.dumps(geometry, indent=2) + ' as const;\n')
    if args.write:
        OUTPUT.write_text(result, encoding='utf-8')
    else:
        assert OUTPUT.read_text(encoding='utf-8') == result, 'Run this verifier with --write to refresh the app input'
    print('6/8 seats: SVG tessellation, 18 equal cells per arm, safe cells, arrows, and JSON route/center agreement verified.')


if __name__ == '__main__':
    main()
