// Gate G18 — overlaps are never exposed twice (2026-11-17, core/geom/heal.js): where exposed objects
// of a cell overlap, the largest dose wins; at equal dose the overlap counts once. The exposure, the
// corrections and the write planning get the healed layout; the design is left as drawn.
import { check, section, summary } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect, makeCircle, groupKeyOf, area } from '../src/core/geom/shapes.js';
import { healOverlaps } from '../src/core/geom/heal.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { defaultPsfSettings } from '../src/core/project.js';

const um = (v) => v * 1000;
const project = (L) => ({ library: L, psf: { ...defaultPsfSettings(), mode: 'manual' } });
const designed = (L, pts) => createEngine(project(healOverlaps(L))).doseAt(pts, 'designed');
const areaOf = (shapes) => shapes.reduce((a, s) => a + area(s), 0);

section('The same dose');
{
  const L = makeLibrary();
  const a = makeRect(um(5), 0, um(5), um(2.5), 100), b = makeRect(um(10), 0, um(5), um(2.5), 100);      // overlap 5 × 5 µm
  L.cells.TOP.shapes.push(a, b);
  const raw = createEngine(project(L)).doseAt([[um(7.5), 0]], 'designed');
  const st = {}, H = healOverlaps(L, st), d = designed(L, [[um(7.5), 0], [um(1), 0], [um(14), 0], [um(20), 0]]);
  check('as drawn, the overlap would be written twice (200)', Math.abs(raw[0] - 200) < 1e-6, `${raw[0]}`);
  check('healed: the overlap is exposed once (100), the rest unchanged', Math.abs(d[0] - 100) < 1e-6 && Math.abs(d[1] - 100) < 1e-6 && Math.abs(d[2] - 100) < 1e-6 && d[3] === 0, d.join(' '));
  check('the area written is that of the union', Math.abs(areaOf(H.cells.TOP.shapes) - (2 * um(10) * um(5) - um(5) * um(5))) < 10, `${areaOf(H.cells.TOP.shapes)}`);
  check('the first shape is kept whole, the second trimmed; both keep their ids', H.cells.TOP.shapes[0] === a && H.cells.TOP.shapes[1].id === b.id && H.cells.TOP.shapes[1] !== b && st.objects === 1);
  check('the design is not changed', L.cells.TOP.shapes.length === 2 && L.cells.TOP.shapes[1] === b && b.kind === 'rect');
}

section('Different doses: the largest wins');
{
  const L = makeLibrary();
  const big = makeRect(0, 0, um(10), um(10), 100), small = makeRect(0, 0, um(1), um(1), 300);          // a 2 µm square at 300 inside a 20 µm one at 100
  L.cells.TOP.shapes.push(big, small);
  const d = designed(L, [[0, 0], [um(5), um(5)]]);
  check('a high-dose feature inside a low-dose area keeps its dose (300, not 400); the area around keeps 100', Math.abs(d[0] - 300) < 1e-6 && Math.abs(d[1] - 100) < 1e-6, d.join(' '));
  const L2 = makeLibrary(); L2.cells.TOP.shapes.push(makeRect(0, 0, um(1), um(1), 300), makeRect(0, 0, um(10), um(10), 100));
  const d2 = designed(L2, [[0, 0], [um(5), um(5)]]);
  check('… whatever the drawing order', Math.abs(d2[0] - 300) < 1e-6 && Math.abs(d2[1] - 100) < 1e-6, d2.join(' '));
  const H = healOverlaps(L), pieces = H.cells.TOP.shapes.filter((s) => groupKeyOf(s) === big.id || s.id === big.id);
  check('the large shape becomes a body with a hole, still under its own key', pieces.length >= 2 && pieces.every((s) => s.groupId === big.id) && Math.abs(areaOf(pieces) - (um(20) * um(20) - um(2) * um(2))) < 10, `${pieces.length} pieces`);
  const L3 = makeLibrary(); L3.cells.TOP.shapes.push(makeRect(0, 0, um(5), um(5), 100), makeRect(0, 0, um(1), um(1), 50));
  const st = {}, H3 = healOverlaps(L3, st);
  check('a lower dose drawn wholly inside a higher one is not written at all', H3.cells.TOP.shapes.length === 1 && designed(L3, [[0, 0]])[0] === 100);
  const L4 = makeLibrary(); L4.cells.TOP.shapes.push(makeCircle(0, 0, um(3), 200), makeRect(um(4), 0, um(3), um(1), 100));
  const d4 = designed(L4, [[um(2), 0], [um(6), 0], [0, um(2)]]);
  check('a bar crossing a circle of higher dose: 200 in the circle, 100 in the rest of the bar', Math.abs(d4[0] - 200) < 1e-6 && Math.abs(d4[1] - 100) < 1e-6 && Math.abs(d4[2] - 200) < 1e-6, d4.join(' '));
}

section('What is left alone');
{
  const L = makeLibrary();
  L.cells.TOP.shapes.push(makeRect(um(5), 0, um(5), um(2.5), 100), makeRect(um(15), 0, um(5), um(2.5), 100));   // sharing an edge
  check('shapes that only touch: the same library object comes back', healOverlaps(L) === L);
  const L2 = makeLibrary();
  const a = makeRect(um(5), 0, um(5), um(2.5), 100), b = makeRect(um(10), 0, um(5), um(2.5), 100); a.groupId = b.groupId = 'g1';
  L2.cells.TOP.shapes.push(a, b);
  check('a fused group is one object: nothing to heal inside it', healOverlaps(L2) === L2);
  const L3 = makeLibrary(); const m = makeRect(0, 0, um(5), um(5), 100, '10/0');                              // the marker layer is not exposed
  L3.cells.TOP.shapes.push(makeRect(0, 0, um(2), um(2), 100), m);
  check('shapes on layers that are not exposed (markers, device areas) are not touched', healOverlaps(L3) === L3);
  const L4 = makeLibrary(); const w = makeRect(um(10), 0, um(5), um(2.5), 100); w.writeDose = 137;
  L4.cells.TOP.shapes.push(makeRect(um(5), 0, um(5), um(2.5), 100), w);
  const H4 = healOverlaps(L4);
  check('a trimmed shape keeps the writing dose a correction gave it', H4.cells.TOP.shapes[1].writeDose === 137 && H4.cells.TOP.shapes[1].dose === 100);
}
process.exitCode = summary('G18 overlaps') ? 1 : 0;
