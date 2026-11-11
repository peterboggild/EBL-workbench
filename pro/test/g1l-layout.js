// Gate G1L — layout model (stage 1): transforms, shapes, hierarchy, arrays, project files,
// PPS import. Brute force is the reference wherever there is a shortcut.

import { check, section, summary, relErr } from './lib.js';
import { gdsTransform, compose, invert, apply, applyBBox, IDENTITY } from '../src/core/geom/transform.js';
import { makeRect, makeCircle, makePoly, transformShape, signedDistance, inside, outlineWorld, bboxWorld, area, roundToDbu } from '../src/core/geom/shapes.js';
import {
  makeLibrary, makeCell, makeRef, cellBBox, refBBox, visibleRange, elementTransform, hitRef, flatStats,
  makeArrayCell, explodeRef, placeCell, renameCell, deleteCell, forEachFlatPolygon, references,
} from '../src/core/geom/library.js';
import { projectToJSON, projectFromJSON, demoProject, importPPS } from '../src/core/project.js';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const R = (a, b) => a + (b - a) * rnd();

// ------------------------------------------------------------------
section('Transforms');
{
  const T = gdsTransform({ x: 5, y: 7, rot: 90, mag: 2, mirrorX: true });
  const [x, y] = apply(T, 1, 2);       // mirror → (1,−2), ×2 → (2,−4), rot 90° → (4, 2), + (5,7)
  check('GDS order: mirror, magnify, rotate, translate', x === 9 && y === 9, `(${x}, ${y})`);
  const t90 = gdsTransform({ rot: 90 });
  check('rotation by 90° is exact (integers stay integers)', t90.a === 0 && t90.b === 1 && t90.c === -1 && t90.d === 0);
  let worst = 0;
  for (let k = 0; k < 200; k++) {
    const A = gdsTransform({ x: R(-1e6, 1e6), y: R(-1e6, 1e6), rot: R(0, 360), mag: R(0.2, 5), mirrorX: rnd() < 0.5 });
    const I = compose(A, invert(A));
    worst = Math.max(worst, Math.abs(I.a - 1), Math.abs(I.b), Math.abs(I.c), Math.abs(I.d - 1), Math.abs(I.e) / 1e6, Math.abs(I.f) / 1e6);
  }
  check('compose(A, invert(A)) = identity', worst < 1e-12, `max deviation ${worst.toExponential(2)}`);
}

// ------------------------------------------------------------------
section('Shapes under placement transforms');
{
  let worst = 0;
  for (let k = 0; k < 300; k++) {
    const kind = ['rect', 'circle', 'poly'][k % 3];
    let s = kind === 'rect' ? makeRect(R(-500, 500), R(-500, 500), R(10, 300), R(10, 300), 100)
      : kind === 'circle' ? makeCircle(R(-500, 500), R(-500, 500), R(10, 300), 100)
      : makePoly([[0, 0], [R(100, 400), R(-50, 50)], [R(100, 400), R(100, 300)], [R(-100, 50), R(100, 300)]], 100);
    s.rot = R(-180, 180);
    const P = { x: R(-1e4, 1e4), y: R(-1e4, 1e4), rot: R(0, 360), mag: R(0.5, 3), mirrorX: rnd() < 0.5 };
    const t = transformShape(s, P), T = gdsTransform(P);
    for (let q = 0; q < 10; q++) {
      const px = s.cx + R(-600, 600), py = s.cy + R(-600, 600);
      const [qx, qy] = apply(T, px, py);
      worst = Math.max(worst, Math.abs(signedDistance(t, qx, qy) - P.mag * signedDistance(s, px, py)) / P.mag);
      if (inside(t, qx, qy) !== inside(s, px, py) && Math.abs(signedDistance(s, px, py)) > 1e-6) worst = Infinity;
    }
  }
  check('transformShape agrees with the GDS transform (signed distance × mag)', worst < 1e-6, `max |Δ| ${worst.toExponential(2)} nm`);
  const c = makeCircle(0, 0, 10000, 100);
  const n = outlineWorld(c, 1).length;
  const sag = 10000 * (1 - Math.cos(Math.PI / n));
  check('circle outline chord error ≤ 1 nm', sag <= 1, `${n} segments, sagitta ${sag.toFixed(3)} nm`);
  const r = roundToDbu(makeRect(10.4, -3.6, 50.3, 20.2, 100));
  check('roundToDbu puts widths and centre on the 1 nm grid', r.cx === 10 && r.cy === -4 && 2 * r.hw === 101 && 2 * r.hh === 40);
}

// ------------------------------------------------------------------
section('Hierarchy and arrays');
function sampleLib() {
  const lib = makeLibrary();
  const cell = makeCell('U');
  cell.shapes.push(makeRect(0, 0, 100, 50, 100), makeCircle(400, 0, 80, 200));
  lib.cells.U = cell;
  return lib;
}
{
  const lib = sampleLib();
  check('cell bbox', JSON.stringify(cellBBox(lib, 'U')) === JSON.stringify({ x1: -100, y1: -80, x2: 480, y2: 80 }));
  const ref = makeRef('U', { x: 1000, y: 2000, cols: 3, rows: 2, colStep: [1000, 0], rowStep: [0, 500] });
  lib.cells.TOP.refs.push(ref);
  const bb = refBBox(lib, ref);
  check('array bbox (3 × 2)', bb.x1 === 900 && bb.x2 === 3480 && bb.y1 === 1920 && bb.y2 === 2580, JSON.stringify(bb));
  const st = flatStats(lib, 'TOP');
  check('flattened shape count 6 × 2 = 12', st.shapes === 12);
  check('flattened area', relErr(st.area['1/0'], 6 * (200 * 100 + Math.PI * 80 * 80)) < 1e-12);

  // visibleRange is a superset of the brute-force overlap set, for arbitrary lattices
  let missed = 0, exactOrtho = true, tried = 0;
  for (let k = 0; k < 400; k++) {
    const skew = k % 4;
    const r2 = makeRef('U', {
      x: R(-5e3, 5e3), y: R(-5e3, 5e3), rot: skew ? R(0, 360) : 0, mag: R(0.5, 2), mirrorX: rnd() < 0.3,
      cols: 1 + Math.floor(R(0, 30)), rows: 1 + Math.floor(R(0, 30)),
      colStep: skew === 3 ? [R(300, 1500), R(-400, 400)] : [R(600, 1500), 0],
      rowStep: skew === 3 ? [R(-400, 400), R(300, 1500)] : [0, R(300, 900)],
    });
    const view = { x1: R(-5e3, 3e4), y1: R(-5e3, 2e4) }; view.x2 = view.x1 + R(10, 8e3); view.y2 = view.y1 + R(10, 8e3);
    const rg = visibleRange(lib, r2, view);
    const ub = cellBBox(lib, 'U');
    let brute = 0;
    for (let i = 0; i < r2.cols; i++) for (let j = 0; j < r2.rows; j++) {
      const b = applyBBox(elementTransform(r2, i, j), ub);
      const hit = b.x1 <= view.x2 && view.x1 <= b.x2 && b.y1 <= view.y2 && view.y1 <= b.y2;
      if (!hit) continue;
      brute++;
      if (!rg || i < rg.i0 || i > rg.i1 || j < rg.j0 || j > rg.j1) missed++;
    }
    tried++;
    if (!skew && rg && brute && (rg.i1 - rg.i0 + 1) * (rg.j1 - rg.j0 + 1) !== brute) exactOrtho = false;
  }
  check('visible range never misses an overlapping element (400 random lattices/views)', missed === 0, `${missed} missed`);
  check('visible range is exact for axis-aligned arrays', exactOrtho);

  const h1 = hitRef(lib, 'TOP', 2400, 2500);      // centre of the circle in element (1, 1)
  check('hitRef finds the element under the cursor', h1 && h1.i === 1 && h1.j === 1, h1 ? `(${h1.i}, ${h1.j})` : 'none');
  check('hitRef ignores the gap between elements', hitRef(lib, 'TOP', 1600, 2250) === null);
}
{
  // makeArrayCell + explode (1 × 1) puts every shape back where it was
  const lib = makeLibrary();
  const top = lib.cells.TOP;
  const a = makeRect(1000, 1000, 100, 100, 100), b = makePoly([[2000, 1000], [2600, 1100], [2300, 1700]], 150);
  b.rot = 25;
  top.shapes.push(a, b);
  const before = [a, b].map((s) => bboxWorld(s));
  const { ref } = makeArrayCell(lib, 'TOP', new Set([a.id, b.id]), { cols: 1, rows: 1, name: 'PAIR' });
  check('makeArrayCell moves the selection into a new cell', top.shapes.length === 0 && lib.cells.PAIR.shapes.length === 2 && top.refs.length === 1);
  explodeRef(lib, 'TOP', ref.id);
  const after = top.shapes.map((s) => bboxWorld(s));
  const dev = Math.max(...before.flatMap((bb, k) => ['x1', 'y1', 'x2', 'y2'].map((q) => Math.abs(bb[q] - after[k][q]))));
  check('… and explode restores them exactly', dev < 1e-9, `max |Δ| ${dev.toExponential(2)} nm`);
}
{
  // explode of a rotated, mirrored array that itself contains an array: same flat geometry
  const lib = sampleLib();
  const mid = makeCell('MID');
  mid.shapes.push(makeRect(0, 900, 300, 40, 100));
  mid.refs.push(makeRef('U', { x: 200, y: 0, rot: 30, mirrorX: true, cols: 2, rows: 3, colStep: [700, 100], rowStep: [-50, 400] }));
  lib.cells.MID = mid;
  const r = makeRef('MID', { x: 5000, y: -3000, rot: 72, mag: 1.5, mirrorX: true, cols: 2, rows: 2, colStep: [4000, 0], rowStep: [500, 3500] });
  lib.cells.TOP.refs.push(r);
  const flat = () => { const pts = []; forEachFlatPolygon(lib, 'TOP', (layer, poly) => pts.push(...poly.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`))); return pts.sort(); };
  const f0 = flat();
  explodeRef(lib, 'TOP', r.id);
  const f1 = flat();
  const same = f0.length === f1.length && f0.every((v, i) => v === f1[i]);
  check('explode of nested rotated/mirrored arrays keeps the flat geometry', same, `${f0.length} vs ${f1.length} points`);
  check('placing a cell inside its own child is refused', (() => { try { placeCell(lib, 'U', 'MID'); return false; } catch { return true; } })());
  check('references() sees the transitive link', references(lib, 'MID', 'U') && !references(lib, 'U', 'MID'));
  renameCell(lib, 'U', 'UNIT');
  check('renameCell updates every reference', lib.cells.MID.refs[0].cell === 'UNIT' && !lib.cells.U);
  check('deleteCell refuses a cell that is still placed', (() => { try { deleteCell(lib, 'UNIT'); return false; } catch { return true; } })());
}

// ------------------------------------------------------------------
section('Project files and PPS import');
{
  const p = demoProject();
  const back = projectFromJSON(projectToJSON(p));
  check('demo project round trip (.ebw.json)', JSON.stringify(back.library) === JSON.stringify(p.library));
  const st = flatStats(p.library, 'TOP');
  check('demo: 7 shapes + 2 device areas + 40 × 40 dot array = 1609 flat shapes', st.shapes === 1609, `${st.shapes}`);

  const ppsShapes = [
    { id: 'a', type: 'rect', cx: 10, cy: 5, rot_deg: 30, hw: 2, hh: 1, targetDose: 100, writeDose: 140, corrected: true, fusedWith: 'g1' },
    { id: 'b', type: 'poly', cx: -3, cy: 4, rot_deg: -20, pts: [{ x: -1, y: -1 }, { x: 2, y: -0.5 }, { x: 0.5, y: 2 }], targetDose: 120, writeDose: 120, corrected: false, fusedWith: null },
    { id: 'c', type: 'circle', cx: 0, cy: -2, r: 1.5, targetDose: 80, writeDose: 80, corrected: false },
  ];
  const imp = projectFromJSON({ psf: { alpha_nm: 8, beta_nm: 30000, eta: 0.7, keV: 100, substrate: 'Si' }, shapes: ppsShapes });
  const shapes = imp.library.cells.TOP.shapes;
  // PPS world point inside test, its own convention (µm, y down, rotation sense of y-down screen)
  const ppsInside = (s, x, y) => {
    const t = -(s.rot_deg || 0) * Math.PI / 180, dx = x - s.cx, dy = y - s.cy;
    const px = dx * Math.cos(t) - dy * Math.sin(t), py = dx * Math.sin(t) + dy * Math.cos(t);
    if (s.type === 'rect') return Math.abs(px) <= s.hw && Math.abs(py) <= s.hh;
    if (s.type === 'circle') return px * px + py * py <= s.r * s.r;
    let ins = false; const P = s.pts;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[j].y > py) !== (P[i].y > py) && px < (P[i].x - P[j].x) * (py - P[j].y) / (P[i].y - P[j].y) + P[j].x) ins = !ins;
    return ins;
  };
  let mism = 0;
  for (let k = 0; k < 3000; k++) {
    const x = R(-6, 14), y = R(-5, 8);
    for (let q = 0; q < 3; q++) if (ppsInside(ppsShapes[q], x, y) !== inside(shapes[q], x * 1000, -y * 1000)) mism++;
  }
  check('PPS import: every shape covers the mirrored region (µm→nm, y down→up)', mism === 0, `${mism} mismatches in 9000 points`);
  check('PPS import keeps target, write dose and fusing', shapes[0].dose === 100 && shapes[0].writeDose === 140 && shapes[0].groupId === 'g1' && shapes[1].writeDose === null);
  check('PPS import converts σ to the notes convention (×√2)', Math.abs(imp.psf.alpha - 8 * Math.SQRT2) < 1e-12 && Math.abs(imp.psf.beta - 30000 * Math.SQRT2) < 1e-9);
  check('unknown JSON is refused', (() => { try { projectFromJSON({ hello: 1 }); return false; } catch { return true; } })());
}

process.exitCode = summary('G1L layout model') ? 1 : 0;
