// Gate G2 — exposure engine (DESIGN.md §9). Reference: the exact dose of rectangles (any
// rotation) under a sum of Gaussians, Σ w·¼[erf((hw−u)/s)+erf((hw+u)/s)][erf((hh−v)/s)+erf((hh+v)/s)].

import { check, section, summary, relErr } from './lib.js';
import { erf } from '../src/core/math.js';
import { makeLibrary, makeCell, makeRef, explodeRef, cloneLibrary } from '../src/core/geom/library.js';
import { makeRect, makeCircle, toLocal, outlineWorld } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { splitPSF } from '../src/core/psf/split.js';
import { makeAnalyticPSF } from '../src/core/psf/analytic.js';
import { srCumulative, polygonSR } from '../src/core/exposure/shortrange.js';
import { defaultPsfSettings } from '../src/core/project.js';
import { psfToCSV } from '../src/core/psf/table.js';
import { importTableText } from '../src/core/psf/table.js';

let seed = 3;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const R = (a, b) => a + (b - a) * rnd();

const rectDose = (s, terms, x, y) => {
  const [u, v] = toLocal(s, x, y);
  let d = 0;
  for (const t of terms) d += t.w * 0.25 * (erf((s.hw - u) / t.s) + erf((s.hw + u) / t.s)) * (erf((s.hh - v) / t.s) + erf((s.hh + v) / t.s));
  return d;
};
const exactDose = (shapes, terms, x, y) => shapes.reduce((a, s) => a + (s.writeDose ?? s.dose) * rectDose(s, terms, x, y), 0);

const SI100 = { alpha: 8.05, beta: 31200, eta: 0.7 };
const project = (lib, p = SI100) => ({ library: lib, psf: { ...defaultPsfSettings(), mode: 'manual', ...p } });
const um = (v) => v * 1000;

// ------------------------------------------------------------------
section('Exact short range (polar edge integral) against the erf product');
{
  const psf = makeAnalyticPSF(SI100);
  const sp = splitPSF(psf);
  const K = srCumulative(sp, true);
  let worst = 0;
  for (let k = 0; k < 60; k++) {
    const s = makeRect(R(-50, 50), R(-50, 50), R(5, 120), R(5, 120), 1);
    s.rot = R(0, 180);
    const poly = outlineWorld(s);
    for (let q = 0; q < 20; q++) {
      // points inside, outside, on and near edges and corners
      const pick = q % 4 === 0 ? poly[q % 4] : [s.cx + R(-1.4, 1.4) * s.hw * 1.3, s.cy + R(-1.4, 1.4) * s.hh * 1.3];
      const [x, y] = q % 4 === 0 ? [pick[0] + R(-3, 3), pick[1] + R(-3, 3)] : pick;
      const ref = rectDose(s, sp.sr.terms, x, y);
      worst = Math.max(worst, Math.abs(polygonSR(K, poly, x, y) - ref));
    }
  }
  check('rotated rectangles, 1200 points incl. corners and edges', worst < 1e-8, `max |Δ| ${worst.toExponential(2)} (unit dose; SR weight ${sp.sr.integral.toFixed(4)})`);
}

// ------------------------------------------------------------------
section('Delivered dose (exact SR + long-range grid) against the exact sum, 200 µm layout');
const lib = makeLibrary();
const shapes = [
  makeRect(um(40), um(100), um(25), um(25), 100),                                 // 50 µm pad
  ...[0, 1, 2, 3].map((i) => makeRect(um(110 + 6 * i), um(100), um(1.5), um(20), 100)), // grating
  makeRect(um(170), um(100), um(0.5), um(20), 100),                               // isolated 1 µm line
  Object.assign(makeRect(um(150), um(40), um(8), um(3), 100), { rot: 33 }),       // rotated bar
];
lib.cells.TOP.shapes.push(...shapes);
{
  const eng = createEngine(project(lib));
  const terms = eng.psf.gauss;
  const pts = [];
  for (let k = 0; k <= 400; k++) pts.push([um(5 + 0.475 * k), um(100)]);
  for (let k = 0; k < 300; k++) pts.push([R(0, um(200)), R(um(20), um(140))]);
  const t0 = performance.now();
  const got = eng.doseAt(pts);
  const ms = performance.now() - t0;
  let worst = 0, at = null;
  for (let k = 0; k < pts.length; k++) {
    const e = Math.abs(got[k] - exactDose(shapes, terms, ...pts[k]));
    if (e > worst) { worst = e; at = pts[k]; }
  }
  check('max |Δ| ≤ 1 % of the nominal dose (701 points)', worst <= 1, `${worst.toFixed(3)} µC/cm² at (${(at[0] / 1000).toFixed(1)}, ${(at[1] / 1000).toFixed(1)}) µm; ${ms.toFixed(0)} ms`);
}

section('Analytic limits (notes Eq. 2.16)');
{
  const L = makeLibrary();
  const pad = makeRect(0, 0, um(250), um(250), 100), line = makeRect(um(600), 0, um(0.5), um(150), 100);
  L.cells.TOP.shapes.push(pad, line);
  const eng = createEngine(project(L));
  const [centre, edge, lineC] = eng.doseAt([[0, 0], [um(250), 0], [um(600), 0]]);
  check('500 µm pad centre = full dose (1 + η)/(1 + η)', Math.abs(centre / 100 - 1) < 0.005, `${(centre / 100).toFixed(4)}`);
  check('pad edge midpoint = ½', Math.abs(edge / 100 - 0.5) < 0.005, `${(edge / 100).toFixed(4)}`);
  const ref = exactDose([line], eng.psf.gauss, um(600), 0) / 100;
  check('isolated 1 µm line ≈ 1/(1+η) = 0.588 (+ its own small backscatter)', Math.abs(lineC / 100 - ref) < 0.005 && Math.abs(ref - 1 / 1.7) < 0.02, `${(lineC / 100).toFixed(4)} vs exact ${ref.toFixed(4)}`);
}

section('Raster path agrees with the point path away from edges');
{
  const eng = createEngine(project(lib));
  const grid = { x0: um(0), y0: um(60), dx: 500, nx: 400, ny: 80 };
  const ras = eng.raster(grid, 'delivered');
  const pts = [], idx = [];
  for (let j = 2; j < grid.ny; j += 7) for (let i = 1; i < grid.nx; i += 13) {
    const x = grid.x0 + (i + 0.5) * grid.dx, y = grid.y0 + (j + 0.5) * grid.dx;
    const nearEdge = shapes.some((s) => { const [u, v] = toLocal(s, x, y); return Math.abs(Math.abs(u) - s.hw) < 3 * grid.dx && Math.abs(v) < s.hh + 3 * grid.dx || Math.abs(Math.abs(v) - s.hh) < 3 * grid.dx && Math.abs(u) < s.hw + 3 * grid.dx; });
    if (!nearEdge) { pts.push([x, y]); idx.push(j * grid.nx + i); }
  }
  const pt = eng.doseAt(pts);
  const worst = Math.max(...pts.map((_, k) => Math.abs(ras[idx[k]] - pt[k])));
  check(`raster vs points (${pts.length} cells ≥ 3 cells from any edge)`, worst < 1, `max |Δ| ${worst.toFixed(3)} µC/cm²`);
  const des = eng.raster(grid, 'designed');
  const padCell = Math.floor((um(40) - grid.x0) / grid.dx) + Math.floor((um(90) - grid.y0) / grid.dx) * grid.nx;
  check('designed raster = target dose inside the pad', Math.abs(des[padCell] - 100) < 1e-4);
}

section('Fused overlap counted once; arrays equal their exploded shapes');
{
  const L = makeLibrary();
  const a = makeRect(um(5), 0, um(5), um(2.5), 100), b = makeRect(um(10), 0, um(5), um(2.5), 100);
  a.groupId = b.groupId = 'g1';
  L.cells.TOP.shapes.push(a, b);
  const eng = createEngine(project(L));
  const union = makeRect(um(7.5), 0, um(7.5), um(2.5), 100);
  const pts = [[um(7.5), 0], [um(0), 0], [um(15), um(1)], [um(7.5), um(2.5)], [um(20), 0]];
  const got = eng.doseAt(pts), des = eng.doseAt([[um(7.5), 0]], 'designed');
  const worst = Math.max(...pts.map((p, k) => Math.abs(got[k] - exactDose([union], eng.psf.gauss, ...p))));
  check('fused pair delivers like their union (overlap once)', worst < 1, `max |Δ| ${worst.toFixed(3)}`);
  check('designed dose in the overlap = 100, not 200', Math.abs(des[0] - 100) < 1e-9, `${des[0]}`);

  const L2 = makeLibrary();
  const c = makeCell('SQ'); c.shapes.push(makeRect(0, 0, 400, 400, 120), makeCircle(1500, 0, 300, 90));
  L2.cells.SQ = c;
  const ref = makeRef('SQ', { x: 0, y: 0, rot: 20, cols: 20, rows: 15, colStep: [3000, 500], rowStep: [-300, 2500] });
  L2.cells.TOP.refs.push(ref);
  const L3 = cloneLibrary(L2);
  explodeRef(L3, 'TOP', L3.cells.TOP.refs[0].id);
  const e2 = createEngine(project(L2)), e3 = createEngine(project(L3));
  const q = []; for (let k = 0; k < 200; k++) q.push([R(-5000, 60000), R(-2000, 40000)]);
  const d2 = e2.doseAt(q), d3 = e3.doseAt(q);
  const w = Math.max(...q.map((_, k) => Math.abs(d2[k] - d3[k])));
  check('20 × 15 rotated, skewed array = its exploded shapes', w < 1e-6, `max |Δ| ${w.toExponential(2)}`);
}

section('Tabulated PSF and 30 keV');
{
  const csv = psfToCSV(makeAnalyticPSF(SI100));
  const { psf } = importTableText(csv);
  const P = { library: lib, psf: { ...defaultPsfSettings(), mode: 'table', table: { r: Array.from(psf.r), f: Array.from(psf.f), meta: psf.meta } } };
  const eng = createEngine(P);
  const pts = []; for (let k = 0; k <= 200; k++) pts.push([um(5 + 0.95 * k), um(100)]);
  const got = eng.doseAt(pts);
  const ref = makeAnalyticPSF(SI100).gauss;
  const worst = Math.max(...pts.map((p, k) => Math.abs(got[k] - exactDose(shapes, ref, ...p))));
  check('PSF imported as a table (fitted, residual on the grid) within 1 %', worst <= 1, `max |Δ| ${worst.toFixed(3)} µC/cm²; fit β ${(eng.psf.fit.beta / 1000).toFixed(3)} µm`);

  const p30 = { alpha: 9.7, beta: 3990, eta: 0.74 };
  const e30 = createEngine(project(lib, p30));
  const g30 = e30.doseAt(pts);
  const t30 = makeAnalyticPSF(p30).gauss;
  const w30 = Math.max(...pts.map((p, k) => Math.abs(g30[k] - exactDose(shapes, t30, ...p))));
  check('30 keV (β ≈ 4 µm) within 1 %', w30 <= 1, `max |Δ| ${w30.toFixed(3)} µC/cm²`);
}

process.exitCode = summary('G2 exposure') ? 1 : 0;
