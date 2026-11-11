// Gate G12 — the AI assistant's operation language and engine (src/core/ai/spec.js), without any
// AI: the operations a model would write, applied to a library. Gaps must come out exact on the
// real outlines, containment must hold, arrays must be stored as arrays, and every operation on a
// selection must do what it says. The original library is never touched (the engine works on a copy).

import { check, section, summary, relErr } from './lib.js';
import { applyOps, parseReply, makeElement, makeLattice, elementOutline } from '../src/core/ai/spec.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect, makeCircle, outlineWorld, bboxWorld } from '../src/core/geom/shapes.js';
import { makeGenShapes } from '../src/core/geom/primitives.js';
import { signedArea } from '../src/core/geom/clip.js';

const ctx = { nominalDose: 100, activeLayer: '1/0', viewBBox: { x1: -50000, y1: -50000, x2: 50000, y2: 50000 }, defaultCentre: [0, 0],
  // a stand-in for the page's text outlines: each character a 0.6 h × h block, with a square hole
  textPolygons: (text, { heightNm: h }) => [...text].map((_, i) => {
    const x0 = i * 0.8 * h - (text.length * 0.8 * h) / 2, w = 0.6 * h;
    return { outer: [[x0, -h / 2], [x0 + w, -h / 2], [x0 + w, h / 2], [x0, h / 2]], holes: [[[x0 + 0.2 * h, -0.1 * h], [x0 + 0.2 * h, 0.1 * h], [x0 + 0.4 * h, 0.1 * h], [x0 + 0.4 * h, -0.1 * h]]] };
  }) };
const run = (lib, ops, sel = [], c = ctx) => applyOps(lib, lib.top, sel, ops, c);
const A = (p) => Math.abs(signedArea(p));
function segDist(px, py, ax, ay, bx, by) { const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay, L = vx * vx + vy * vy, t = L > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / L)) : 0; return Math.hypot(wx - t * vx, wy - t * vy); }
function polyDist(p, q) { let d = Infinity; for (const [x, y] of p) for (let i = 0, j = q.length - 1; i < q.length; j = i++) d = Math.min(d, segDist(x, y, q[j][0], q[j][1], q[i][0], q[i][1])); for (const [x, y] of q) for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, segDist(x, y, p[j][0], p[j][1], p[i][0], p[i][1])); return d; }
// the smallest edge-to-edge distance between neighbouring created shapes (brute force on a sample)
function nearestGap(shapes, sample = 40) {
  const outl = shapes.map((s) => outlineWorld(s)), cen = shapes.map((s) => [s.cx, s.cy]);
  let best = Infinity;
  for (let a = 0; a < Math.min(sample, shapes.length); a++) {
    const order = cen.map((c, i) => [Math.hypot(c[0] - cen[a][0], c[1] - cen[a][1]), i]).sort((u, v) => u[0] - v[0]).slice(1, 8);
    for (const [, b] of order) best = Math.min(best, polyDist(outl[a], outl[b]));
  }
  return best;
}

section('Filling a region with hexagons at an exact gap');
{
  const lib = makeLibrary();
  const out = run(lib, [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 0.4 }, lattice: { type: 'hexagonal', gap_um: 0.3 }, region: { type: 'rect', width_um: 20, height_um: 10, center_um: [5, 5] } } }]);
  const sh = out.lib.cells.TOP.shapes;
  check('no errors', !out.errors.length, out.errors.join('; '));
  check('the original library is untouched (the engine works on a copy)', lib.cells.TOP.shapes.length === 0);
  check('hexagons with their parameters (6 corners, flat to flat 400 nm)', sh.length > 100 && sh.every((s) => s.gen?.type === 'ngon' && s.gen.n === 6) && relErr(2 * sh[0].gen.r * Math.cos(Math.PI / 6), 400) < 1e-9, `${sh.length} made`);
  const g = nearestGap(sh);
  check('the edge-to-edge gap between neighbours is 300 nm (±1 nm, the 1 nm grid)', Math.abs(g - 300) <= 1.01, `${g.toFixed(2)} nm`);
  const inside = sh.every((s) => outlineWorld(s).every(([x, y]) => x >= -5000 - 1 && x <= 15000 + 1 && y >= 0 - 1 && y <= 10000 + 1));
  check('full containment: every hexagon lies wholly inside the region', inside);
  // count: area per element of a hexagonal lattice is √3/2 p², p = 400/cos30 ... ≈ the region over the cell
  const p = Math.hypot(...[out.stats.patterns[0]].map(() => 0)) || 0;
  check('the report gives the count, the smallest feature and the gap', out.stats.shapes === sh.length && Math.abs(out.stats.minFeature - 400) < 1e-6 && Math.abs(out.stats.minGap - 300) < 0.5, JSON.stringify({ n: out.stats.shapes, f: out.stats.minFeature, g: out.stats.minGap }));
  const pt = run(lib, [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 0.4 }, lattice: { type: 'hexagonal', gap_um: 0.3 }, region: { type: 'rect', width_um: 20, height_um: 10, center_um: [5, 5], containment: 'center' } } }]);
  check('centre containment admits more (edge elements cross the border)', pt.lib.cells.TOP.shapes.length > sh.length);
  void p;
}

section('Other lattices and the gap solve');
{
  for (const [shape, extra] of [['circle', { diameter_um: 0.2 }], ['square', { side_um: 0.5 }], ['triangle', { side_um: 0.6 }], ['ring', { outer_diameter_um: 1, inner_diameter_um: 0.5 }], ['cross', { width_um: 1, height_um: 1, arm_width_um: 0.2 }]]) {
    for (const type of ['square', 'hexagonal']) {
      const lib = makeLibrary();
      const out = run(lib, [{ op: 'add', pattern: { element: { shape, ...extra }, lattice: { type, gap_um: 0.15 }, region: { type: 'circle', diameter_um: 8, center_um: [0, 0] } } }]);
      const sh = out.lib.cells.TOP.shapes;
      const objs = new Map(); for (const s of sh) { const k = s.groupId || s.id; if (!objs.has(k)) objs.set(k, s); }
      const g = nearestGap([...objs.values()].map((s) => (s.gen?.type === 'ring' ? makeCircle(s.cx, s.cy, s.gen.ro, 1) : s)));
      check(`${shape}s on a ${type} lattice, 150 nm gap`, !out.errors.length && Math.abs(g - 150) <= 1.5, `${g.toFixed(2)} nm, ${objs.size} elements`);
    }
  }
  const lib = makeLibrary();
  const out = run(lib, [{ op: 'add', pattern: { element: { shape: 'rectangle', width_um: 1, height_um: 0.2 }, lattice: { type: 'rectangular', gap_x_um: 0.5, gap_y_um: 0.1 }, region: { type: 'rect', width_um: 10, height_um: 5 } } }]);
  const sh = out.lib.cells.TOP.shapes, xs = [...new Set(sh.map((s) => s.cx))].sort((a, b) => a - b), ys = [...new Set(sh.map((s) => s.cy))].sort((a, b) => a - b);
  check('rectangular lattice: separate gaps in x (0.5 µm) and y (0.1 µm)', Math.abs(xs[1] - xs[0] - 1500) <= 1 && Math.abs(ys[1] - ys[0] - 300) <= 1, `${xs[1] - xs[0]} × ${ys[1] - ys[0]} nm`);
  const el = makeElement({ shape: 'circle', diameter_um: 1 }, 'e', [], ctx), lat = makeLattice({ type: 'square', pitch_um: 0.8 }, el, 'l', []);
  check('a pitch smaller than the element is reported as overlap', lat.overlap === true);
}

section('Arrays, dose tests, text, sweeps');
{
  let lib = makeLibrary();
  let out = run(lib, [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 0.2 }, lattice: { type: 'square', pitch_um: 0.5 }, region: { type: 'array', nx: 100, ny: 40 }, position: { x_um: 10, y_um: 0 } } }]);
  let top = out.lib.cells.TOP;
  check('an nx × ny array is ONE stored array (a cell placed with cols × rows)', top.refs.length === 1 && top.refs[0].cols === 100 && top.refs[0].rows === 40 && top.shapes.length === 0);
  check('…with the pitch as its steps, centred on the position', top.refs[0].colStep[0] === 500 && top.refs[0].rowStep[1] === 500 && Math.abs(top.refs[0].x + 49.5 * 500 - 10000) <= 1, JSON.stringify(top.refs[0]));
  check('…counted as 4000 elements', out.stats.shapes === 4000);
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'square', side_um: 0.3 }, lattice: { type: 'square', pitch_um: 2 }, region: { type: 'array', nx: 5, ny: 5 }, dose_ramp: { axis: 'x', from: 100, to: 500 } } }]);
  top = out.lib.cells.TOP;
  check('a dose test: 5 dose steps (one array per column), 100 → 500 µC/cm²', top.refs.length === 5 && top.refs.every((r) => r.ramp) && relErr(Math.max(...top.refs.map((r) => r.doseScale)) / Math.min(...top.refs.map((r) => r.doseScale)), 5) < 1e-9, out.errors.join(';'));
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 0.4 }, lattice: { type: 'hexagonal', gap_um: 0.3 }, region: { type: 'text', text: 'AB', height_um: 40, center_um: [0, 0] } } }]);
  const tsh = out.lib.cells.TOP.refs.length ? out.lib.cells[out.lib.cells.TOP.refs[0].cell].shapes : out.lib.cells.TOP.shapes;
  check('dots filling the letters of a word, none in the counters (the holes)', tsh.length > 200 && tsh.every((s) => !(Math.abs(s.cy) < 4000 && tsh && false)) && !tsh.some((s) => { const h = 40000; for (let i = 0; i < 2; i++) { const x0 = i * 0.8 * h - 0.8 * h + 0.2 * h; if (s.cx > x0 && s.cx < x0 + 0.2 * h && Math.abs(s.cy) < 0.1 * h) return true; } return false; }), `${tsh.length} dots`);
  check('more than 2000 shapes go into a cell of their own, placed once', out.lib.cells.TOP.refs.length === 1 && out.lib.cells.TOP.refs[0].cols === 1 || tsh.length <= 2000);
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'text', text: 'TEST', height_um: 5 }, position: { x_um: 0, y_um: 20 } } }]);
  const txt = out.lib.cells.TOP.shapes;
  check('solid text: letters with their counters as holes (bodies of hole-free pieces)', txt.length >= 8 && txt.every((s) => s.groupId?.startsWith('gb')));
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 0.1 }, lattice: { type: 'square', pitch_um: 0.3 }, region: { type: 'array', nx: 4, ny: 4 }, sweep: { parameter: 'size', values: [0.1, 0.2, 0.3], direction: 'x', spacing_um: 2 }, position: { x_um: 0, y_um: 0 } } }]);
  const refs = out.lib.cells.TOP.refs;
  check('a size sweep: three arrays side by side', refs.length === 3 && refs[0].x < refs[1].x && refs[1].x < refs[2].x, out.errors.join(';'));
  const diam = refs.map((r) => 2 * out.lib.cells[r.cell].shapes[0].r);
  check('…with the swept diameters 100 / 200 / 300 nm', diam.join() === '100,200,300', diam.join());
  check('…and a label above each (on the marker layer, not exposed)', out.lib.cells.TOP.shapes.filter((s) => s.layer === '10/0').length >= 3);
}

section('Operations on the selection');
{
  const base = () => { const lib = makeLibrary(); const r = makeRect(0, 0, 1000, 500, 100); const h = makeGenShapes({ type: 'ngon', n: 6, r: 1000, phase: 0 }, 5000, 0, 100)[0]; lib.cells.TOP.shapes.push(r, h); return { lib, r, h }; };
  let { lib, r, h } = base();
  let out = run(lib, [{ op: 'resize', bias_um: -0.01 }], [r.id, h.id]);
  let [r2, h2] = out.lib.cells.TOP.shapes;
  check('bias −10 nm: a rectangle shrinks 10 nm on every side (exact)', r2.hw === 990 && r2.hh === 490);
  check('…a hexagon too: flat to flat − 20 nm, still a hexagon', h2.gen?.type === 'ngon' && Math.abs(2 * h2.gen.r * Math.cos(Math.PI / 6) - (2 * 1000 * Math.cos(Math.PI / 6) - 20)) < 1e-6);
  out = run(lib, [{ op: 'transform', move_um: [1, 2] }], [r.id]);
  check('move by (1, 2) µm', out.lib.cells.TOP.shapes[0].cx === 1000 && out.lib.cells.TOP.shapes[0].cy === 2000);
  out = run(lib, [{ op: 'transform', rotate_deg: 90 }], [r.id]);
  check('rotate 90° about its centre', out.lib.cells.TOP.shapes[0].rot === 90 && out.lib.cells.TOP.shapes[0].cx === 0);
  out = run(lib, [{ op: 'set', dose: 250, layer: '3/0' }], [r.id]);
  check('set dose and layer (a new layer is added to the list)', out.lib.cells.TOP.shapes[0].dose === 250 && out.lib.cells.TOP.shapes[0].layer === '3/0' && out.lib.layers.some((l) => l.key === '3/0') && out.newLayers.includes('3/0'));
  out = run(lib, [{ op: 'array', cols: 3, rows: 2, gap_x_um: 1, gap_y_um: 1 }], [r.id]);
  const ar = out.lib.cells.TOP.refs[0];
  check('array from the selection, gap 1 µm (pitch = size + gap)', ar && ar.cols === 3 && ar.rows === 2 && ar.colStep[0] === 3000 && ar.rowStep[1] === 2000, JSON.stringify(ar && { c: ar.colStep, r: ar.rowStep }));
  check('…the original shape moved into the array cell', out.lib.cells.TOP.shapes.length === 1);
  out = run(lib, [{ op: 'duplicate', count: 3, step_um: [0, 2] }], [r.id]);
  check('duplicate 3 times, 2 µm apart', out.lib.cells.TOP.shapes.length === 5 && out.created.length === 3);
  out = run(lib, [{ op: 'delete' }], [h.id]);
  check('delete the selection', out.lib.cells.TOP.shapes.length === 1);
  ({ lib, r, h } = base());
  const big = makeRect(0, 0, 3000, 3000, 100); lib.cells.TOP.shapes = [big, makeRect(0, 0, 1000, 1000, 100)];
  out = run(lib, [{ op: 'boolean', operation: 'subtract' }], lib.cells.TOP.shapes.map((s) => s.id));
  check('boolean subtract (from the largest): a square with a hole', relErr(out.lib.cells.TOP.shapes.reduce((a, s) => a + A(outlineWorld(s)), 0), 36e6 - 4e6) < 1e-9);
  // fill the selected outline with dots, the outline itself goes
  lib = makeLibrary(); const outline = makeCircle(0, 0, 5000, 80); lib.cells.TOP.shapes.push(outline);
  out = run(lib, [{ op: 'fill', pattern: { element: { shape: 'circle', diameter_um: 0.3 }, lattice: { type: 'hexagonal', pitch_um: 0.6 } } }], [outline.id]);
  const dots = out.lib.cells.TOP.shapes;
  check('fill the selection with dots: the outline is replaced by dots inside it', dots.length > 100 && dots.every((s) => s.kind === 'circle' && Math.hypot(s.cx, s.cy) + 150 <= 5001) && !dots.includes(outline));
  check('…with the dose of the outline', dots.every((s) => s.dose === 80));
  out = run(lib, [{ op: 'transform', move_um: [1, 0] }], []);
  check('an operation on an empty selection is an error, not a silent no-op', out.errors.length === 1 && /nothing is selected/.test(out.errors[0]));
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'blob', size_um: 1 } } }]);
  check('an unknown shape is an error that names the shapes that exist', out.errors.length === 1 && /hexagon/.test(out.errors[0]), out.errors[0]);
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 0.1 }, lattice: { type: 'square', pitch_um: 0.001 }, region: { type: 'rect', width_um: 1000, height_um: 1000 } } }]);
  check('a pitch that would make billions of elements is refused before any work', out.errors.length === 1 && /far too many/.test(out.errors[0]), out.errors[0]);
}

section('Booleans inside an element, and on what was just made');
{
  const HEXA = 1.5 * Math.sqrt(3) * (1000 / Math.cos(Math.PI / 6)) ** 2, CIRC = Math.PI * 500 ** 2;   // hexagon 2 µm flat to flat, circle 1 µm
  const bodyArea = (shapes) => shapes.reduce((a, s) => a + A(outlineWorld(s)), 0);
  let lib = makeLibrary();
  let out = run(lib, [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 2, subtract: [{ shape: 'circle', diameter_um: 1 }] }, position: { x_um: 0, y_um: 0 } } }]);
  let sh = out.lib.cells.TOP.shapes;
  check('a hexagon with a round hole: one body of hole-free pieces', !out.errors.length && sh.length >= 2 && sh.every((s) => s.groupId && s.groupId === sh[0].groupId && s.groupId.startsWith('gb')), out.errors.join(';'));
  check('…its area is the hexagon minus the circle', relErr(bodyArea(sh), HEXA - CIRC) < 3e-3, `${(bodyArea(sh) / 1e6).toFixed(4)} vs ${((HEXA - CIRC) / 1e6).toFixed(4)} µm²`);
  check('…and its smallest feature is the wall between hole and edge (500 nm)', Math.abs(out.stats.minFeature - 500) < 2, `${out.stats.minFeature}`);
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 2, subtract: [{ shape: 'circle', diameter_um: 1 }] }, lattice: { type: 'square', gap_um: 1 }, region: { type: 'array', nx: 10, ny: 10 } } }]);
  const ref = out.lib.cells.TOP.refs[0], cellSh = ref && out.lib.cells[ref.cell].shapes;
  check('a 10 × 10 array of holed hexagons is one stored array of the holed shape', ref && ref.cols === 10 && ref.rows === 10 && relErr(bodyArea(cellSh), HEXA - CIRC) < 3e-3);
  // a hexagon has flat top and bottom by default: along x it spans vertex to vertex (2 µm / cos 30°)
  check('…spaced by the outer outline (x pitch = 2.309 µm vertex to vertex + 1 µm gap, ±1 nm)', Math.abs(ref.colStep[0] - (2000 / Math.cos(Math.PI / 6) + 1000)) <= 1, JSON.stringify(ref.colStep));
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'ring', outer_diameter_um: 10, inner_diameter_um: 8, subtract: [{ shape: 'rectangle', width_um: 0.5, height_um: 2, offset_um: [0, -4.5] }] } } }]);
  const sr = out.lib.cells.TOP.shapes, ringA = Math.PI * (25e6 - 16e6);
  check('a split ring (a ring with a slot cut at an offset): a C, no hole left', !out.errors.length && sr.length === 1 && !sr[0].groupId && relErr(A(outlineWorld(sr[0])), ringA - 500 * 1000) < 5e-3, `${sr.length} shapes`);
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'square', side_um: 2, union: [{ shape: 'square', side_um: 2, offset_um: [1, 1] }], rotation_deg: 45 } } }]);
  check('union inside an element, the whole shape turned 45°', !out.errors.length && out.lib.cells.TOP.shapes.length === 1 && relErr(A(outlineWorld(out.lib.cells.TOP.shapes[0])), 7e6) < 1e-3);   // corners turned 45° land on the 1 nm grid
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 1, subtract: [{ shape: 'circle', diameter_um: 2 }] } } }]);
  check('subtracting everything is an error, not an empty shape', out.errors.length === 1 && /nothing is left/.test(out.errors[0]), out.errors[0]);
  // two shapes made by the answer, then the boolean on them ('target': 'created')
  lib = makeLibrary(); lib.cells.TOP.shapes.push(makeRect(50000, 0, 1000, 1000, 100));
  out = run(lib, [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 2 }, position: { x_um: 0, y_um: 0 } } }, { op: 'add', pattern: { element: { shape: 'circle', diameter_um: 1 }, position: { x_um: 0, y_um: 0 } } }, { op: 'boolean', operation: 'subtract', target: 'created' }]);
  sh = out.lib.cells.TOP.shapes;
  check('target created: add a hexagon and a circle, then subtract — the same holed hexagon', !out.errors.length && relErr(bodyArea(sh.filter((s) => s.groupId)), HEXA - CIRC) < 3e-3, out.errors.join(';'));
  check('…the shape that was already there is untouched', sh.some((s) => s.kind === 'rect' && s.cx === 50000) && out.created.length >= 2 && !out.created.includes(lib.cells.TOP.shapes[0].id));
}

section('Reading a reply');
{
  const r = parseReply('Here you go:\n```json\n{"reply":"done","ops":[{"op":"delete"}]}\n```');
  check('JSON inside a code fence and a sentence is found', r.reply === 'done' && r.ops.length === 1);
  let bad = '';
  try { parseReply('no json here'); } catch (e) { bad = e.message; }
  check('a reply without JSON is a clear error', /no JSON/.test(bad));
  check('elementOutline of a rotated rectangle is rotated', Math.abs(elementOutline(makeElement({ shape: 'rectangle', width_um: 2, height_um: 1, rotation_deg: 90 }, 'e', [], ctx))[0][0][1] + 1000) < 1e-9);
}

process.exitCode = summary('G12 AI spec engine') ? 1 : 0;
