// Gate G2P — the packed library the exposure worker receives (src/core/geom/pack.js, 2026-10-05):
// every property of every shape survives the round trip exactly (missing stays missing, null stays
// null, strings with any characters), on the demo, on real GDS files and on hand-made edge cases.
import fs from 'node:fs';
import path from 'node:path';
import { check, section, summary, SRC_ROOT } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { demoProject } from '../src/core/project.js';
import { packLibrary, unpackLibrary } from '../src/core/geom/pack.js';

const same = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Object.is(a, b);
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
};
const round = (lib) => { const { packed, transfer } = packLibrary(lib); return unpackLibrary(structuredClone(packed, { transfer })); };

section('Libraries');
const demo = demoProject().library;
check('the demo project', same(demo, round(demo)));
const dir = path.join(SRC_ROOT, 'test', 'fixtures', 'gds');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.gds'))) {
  const lib = readGds(fs.readFileSync(path.join(dir, f))).library;
  check(`${f}`, same(lib, round(lib)), `${Object.values(lib.cells).reduce((t, c) => t + c.shapes.length, 0)} shapes`);
}

section('Edge cases');
const edge = { top: 'T', layers: [{ key: '1/0' }], cells: { T: { refs: [{ cell: 'A', x: 1, y: 2 }], shapes: [
  { id: 'a', kind: 'rect', cx: 0, cy: 0, hw: 5, hh: 5, dose: 100, writeDose: null, groupId: null, layer: '1/0' },
  { id: 'b\u0000c', kind: 'poly', cx: 1, cy: 2, pts: [[0, 0], [1, 0], [0, 1]], dose: -0, layer: '1/0', groupId: 'g1', extra: { deep: [1, 'x'] } },
  { id: 'c', kind: 'poly', cx: 0, cy: 0, pts: [], layer: '2/0', flag: true },
  { id: 'd', kind: 'circle', cx: 3, cy: 4, r: 2, dose: NaN, layer: 'é ü 🙂' },
] }, A: { shapes: [], refs: [] } } };
const back = round(edge);
check('null, missing, -0, NaN, booleans, nested values, empty pts, unicode and a NUL in a string', same(edge, back), JSON.stringify(back.cells.T.shapes[1]));
check('a missing property is not invented', !('hw' in back.cells.T.shapes[1]) && !('pts' in back.cells.T.shapes[0]) && back.cells.T.shapes[0].writeDose === null);
check('a plain (unpacked) library passes through unpackLibrary unchanged', unpackLibrary(edge) === edge);
process.exitCode = summary('G2P packed library') ? 1 : 0;
