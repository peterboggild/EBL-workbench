// Gate G2R — arrays recovered from a flat layout (src/core/geom/rehier.js): grids of identical
// shapes become array references, the polygons do not change, and the fractured correction run on
// the recovered arrays agrees with the same correction run flat.

import { check, section, summary } from './lib.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect, makePoly } from '../src/core/geom/shapes.js';
import { recoverArrays } from '../src/core/geom/rehier.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

// flat: a 30 × 30 grid of 600 nm squares at 1 µm, two 12 × 12 blocks of L-shapes at 1.5 × 1.2 µm with
// a gap between them, a second grid at the same pitch but offset by 0.5 µm, a pad, a few loose dots
const lib = makeLibrary();
const T = lib.cells.TOP.shapes;
for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) T.push(makeRect(i * 1000, j * 1000, 300, 300, 100));
const L = (x, y) => makePoly([[x, y], [x + 800, y], [x + 800, y + 300], [x + 300, y + 300], [x + 300, y + 900], [x, y + 900]], 100);
for (const bx of [um(40), um(62)]) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) T.push(L(bx + i * 1500, j * 1200));
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) T.push(makeRect(um(90) + 500 + i * 1000, 500 + j * 1000, 200, 200, 100));
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) T.push(makeRect(um(90) + i * 1000, j * 1000, 200, 200, 100));
T.push(makeRect(um(15), um(45), um(8), um(5), 100));
for (const [x, y] of [[um(50), um(30)], [um(53.3), um(31.7)], [um(57.1), um(33)]]) T.push(makeRect(x, y, 150, 150, 100));
const P = { library: lib, psf: PSF };

section('Recovery');
const r = recoverArrays(lib);
const s = r.stats, refs = r.library.cells[r.library.top].refs;
check('the 30 × 30 grid is one array', refs.some((x) => x.cols === 30 && x.rows === 30 && x.colStep[0] === 1000 && x.rowStep[1] === 1000), refs.map((x) => `${x.cols}x${x.rows}`).join(' '));
check('the two L blocks are two arrays of one cell (the gap is not filled)', refs.filter((x) => x.cols === 12 && x.rows === 12).length === 2 && new Set(refs.filter((x) => x.cols === 12).map((x) => x.cell)).size === 1);
check('two grids at the same pitch, offset, stay two arrays', refs.filter((x) => x.cols === 6 && x.rows === 6).length === 2);
check('the pad and the loose dots stay flat', s.shapesFlat === 4, JSON.stringify(s));
check('every shape accounted for', s.shapesFlat + s.elements === T.length);
check('the design library is untouched', lib.cells.TOP.shapes.length === T.length && lib.cells.TOP.refs.length === 0 && Object.keys(lib.cells).length === 1);
{
  const e0 = createEngine(P), e1 = createEngine({ library: r.library, psf: PSF }), b = e0.bbox;
  const grid = { x0: b.x1 - 500, y0: b.y1 - 500, dx: 50, nx: Math.ceil((b.x2 - b.x1 + 1000) / 50), ny: Math.ceil((b.y2 - b.y1 + 1000) / 50) };
  const a = e0.raster(grid, 'designed'), c = e1.raster(grid, 'designed');
  let d = 0; for (let k = 0; k < a.length; k++) d = Math.max(d, Math.abs(a[k] - c[k]));
  check('the same polygons: designed dose raster identical to rounding', d < 1e-3, `max |diff| ${d.toExponential(2)} µC/cm²`);
}
{
  const dup = makeLibrary();
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) dup.cells.TOP.shapes.push(makeRect(i * 1000, j * 1000, 300, 300, 100));
  dup.cells.TOP.shapes.push(makeRect(5000, 5000, 300, 300, 100));      // a duplicate on a grid site
  const rd = recoverArrays(dup);
  check('a duplicate on a grid site stays flat (it doubles the dose there)', rd.stats.shapesFlat === 1 && rd.stats.elements === 400);
}

section('Correction on recovered arrays vs flat');
const tFlat = Date.now();
const flat = fractureCorrect(P, { fit: 'contour', recoverArrays: false });
const msFlat = Date.now() - tFlat;
const tRec = Date.now();
const rec = fractureCorrect(P, { fit: 'contour' });
const msRec = Date.now() - tRec;
console.log(`   flat: ${flat.stats.fragments} fragments, ${msFlat} ms; recovered: ${rec.stats.fragments} fragments in ${rec.stats.arrayClasses} classes, ${msRec} ms`);
check('the recovered run uses the arrays and fractures less', !!rec.stats.recovered && rec.stats.fragments < 0.5 * flat.stats.fragments);
check('both converge', flat.stats.converged && rec.stats.converged);
// delivered dose from each writing library at the flat run's controls (interior and edge points alike)
const pts = flat.controls.map((c) => [c.x, c.y]);
const dF = createEngine({ library: flat.library, psf: PSF }).doseAt(pts), dR = createEngine({ library: rec.library, psf: PSF }).doseAt(pts);
let worst = 0, rms = 0;
flat.controls.forEach((c, n) => { const e = dR[n] / dF[n] - 1; worst = Math.max(worst, Math.abs(e)); rms += e * e; });
rms = Math.sqrt(rms / pts.length);
check('delivered dose agrees with the flat run: rms within 1 %, worst within 3 %', rms < 0.01 && worst < 0.03, `rms ${(100 * rms).toFixed(2)} %, worst ${(100 * worst).toFixed(2)} % over ${pts.length} points`);
check('the outline fidelity is as good as the flat run', rec.stats.outlineWorst < flat.stats.outlineWorst + 0.01, `recovered ${(100 * rec.stats.outlineWorst).toFixed(2)} %, flat ${(100 * flat.stats.outlineWorst).toFixed(2)} %`);
process.exitCode = summary('G2R recovered arrays') ? 1 : 0;
