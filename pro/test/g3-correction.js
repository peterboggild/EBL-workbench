// Gate G3 — proximity correction (DESIGN.md §9): per-shape dose correction on the notes'
// test case (large pad, dense grating of narrow lines, isolated narrow line), and the Wiener
// teaching view.

import { check, section, summary } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { correctPerShape, applyCorrection, clearCorrection, correctionObjects } from '../src/core/pec/pershape.js';
import { wienerCorrection } from '../src/core/pec/wiener.js';
import { defaultPsfSettings } from '../src/core/project.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

function testLayout() {
  const lib = makeLibrary();
  const top = lib.cells.TOP;
  top.shapes.push(makeRect(0, 0, um(250), um(250), 100));                                   // 500 µm pad
  for (let i = 0; i < 11; i++) top.shapes.push(makeRect(um(300) + i * 200, 0, 50, um(10), 100)); // 100 nm lines, 200 nm pitch
  top.shapes.push(makeRect(um(400), 0, 50, um(10), 100));                                   // isolated 100 nm line
  return { library: lib, psf: PSF };
}

section('Per-shape correction: pad + 100 nm grating + isolated 100 nm line (100 keV Si)');
{
  const P = testLayout();
  const t0 = performance.now();
  const res = correctPerShape(P);
  const ms = performance.now() - t0;
  check('converges', res.converged, `${res.iterations} iterations, ${ms.toFixed(0)} ms, final max error ${res.history.at(-1).toExponential(1)}`);
  const ratios = res.controls.map((c) => c.ratio);
  const spread = Math.max(...ratios.map((r) => Math.abs(r - 1)));
  check('edge dose at every control point = ½ target within ±2 %', spread < 0.02, `worst ${(100 * spread).toFixed(3)} %`);
  const byX = (x) => res.controls.find((c) => Math.abs(c.x - x) < um(5) || (c.x > x - um(6) && c.x < x + um(6)));
  const pad = res.controls[0], iso = res.controls.at(-1), mid = res.controls[1 + 5];
  console.log(`   written doses: pad ${pad.write.toFixed(1)}, grating centre line ${mid.write.toFixed(1)}, isolated line ${iso.write.toFixed(1)} µC/cm² (target 100)`);
  check('physics: isolated narrow line gets the most dose, the pad the least', iso.write > mid.write && mid.write > pad.write);
  check('pad keeps ≈ its dose (edge already at ½)', Math.abs(pad.write / 100 - 1) < 0.05, `${pad.write.toFixed(1)}`);

  // uncorrected vs corrected edge doses
  const eng0 = createEngine(P);
  const before = eng0.doseAt(res.controls.map((c) => [c.x, c.y]));
  applyCorrection(P.library, res.doses);
  const eng1 = createEngine(P);
  const after = eng1.doseAt(res.controls.map((c) => [c.x, c.y]));
  const spreadBefore = Math.max(...before) / Math.min(...before), spreadAfter = Math.max(...after) / Math.min(...after);
  check('applied: edge-dose max/min falls to ≈ 1', spreadAfter < 1.03 && spreadBefore > 1.3, `before ${spreadBefore.toFixed(2)}, after ${spreadAfter.toFixed(3)}`);
  clearCorrection(P.library);
  check('clear correction restores the targets', P.library.cells.TOP.shapes.every((s) => s.writeDose === null));
}

section('Arrays: one dose per cell object, control point on the central element');
{
  const lib = makeLibrary();
  const c = makeCell('LINE'); c.shapes.push(makeRect(0, 0, 50, um(5), 100)); lib.cells.LINE = c;
  lib.cells.TOP.refs.push(makeRef('LINE', { x: 0, y: 0, cols: 51, rows: 1, colStep: [300, 0], rowStep: [0, 0] }));
  lib.cells.TOP.shapes.push(makeRect(um(60), 0, 50, um(5), 100));
  const objs = correctionObjects(lib);
  check('two objects (array cell line + isolated line)', objs.length === 2, objs.map((o) => `${o.cell}@${(o.x / 1000).toFixed(2)}µm`).join(', '));
  check('array control point on the central element (x ≈ 25 × 0.3 µm)', Math.abs(objs.find((o) => o.cell === 'LINE').x - (25 * 300 + 50)) < 1);
  const res = correctPerShape({ library: lib, psf: PSF });
  const a = res.controls.find((o) => o.cell === 'LINE'), b = res.controls.find((o) => o.cell === 'TOP');
  check('converges; dense array line needs less dose than the isolated line', res.converged && a.write < b.write, `array ${a.write.toFixed(1)}, isolated ${b.write.toFixed(1)}`);
}

section('Wiener teaching view');
{
  const P = testLayout();
  const eng = createEngine(P);
  const grid = { x0: um(-300), y0: um(-60), dx: 2000, nx: 512, ny: 64 };
  const w = wienerCorrection(eng, grid, { lambda: 0.01 });
  const row = 32, nx = grid.nx;
  // inside the pad, a few β from its edge: delivered ≈ target after correction
  const i = Math.floor((um(100) - grid.x0) / grid.dx);
  check('delivered ≈ target inside the pad after Wiener (λ = 0.01)', Math.abs(w.delivered[row * nx + i] / w.target[row * nx + i] - 1) < 0.03, `${(w.delivered[row * nx + i]).toFixed(1)} vs ${w.target[row * nx + i].toFixed(1)}`);
  const wBig = wienerCorrection(eng, grid, { lambda: 1 });
  check('large λ under-corrects (pad edge region stays below target)', wBig.delivered[row * nx + Math.floor((um(240) - grid.x0) / grid.dx)] < w.delivered[row * nx + Math.floor((um(240) - grid.x0) / grid.dx)]);
  console.log(`   clipped ${(100 * w.clippedFraction).toFixed(2)} %, negative ${(100 * w.negativeFraction).toFixed(2)} % of the raster at λ = 0.01`);
}

process.exitCode = summary('G3 correction') ? 1 : 0;
