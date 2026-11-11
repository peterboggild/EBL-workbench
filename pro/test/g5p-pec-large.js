// Gate G5P — large-layout correction (2026-10-02): the speed-ups change no result, and the
// Beamfox-style options (dose floor, edge equalization with an interior band) do what they say.
//
// Speed-ups checked against the paths they replace:
//   rectangle closed form (Gaussian SR terms)  vs the general edge quadrature
//   long-range operator (coverage built once)  vs doseAt(points, 'longrange') re-rasterised
//   2D FFT convolution (contiguous columns,    vs a direct sum over the kernel
//     skipped padding rows)
//   the whole fractured correction, rectangle path on vs off
import { check, section, summary, relErr } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect, makePoly, makeCircle } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { polygonSR, srCumulative, SR_OPTIONS } from '../src/core/exposure/shortrange.js';
import { splitPSF } from '../src/core/psf/split.js';
import { psfFromSettings } from '../src/core/psf/settings.js';
import { convolve, kernelSpectrum, nextPow2 } from '../src/core/exposure/fft.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const BEAMFOX = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };
const DG100 = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

section('Short range: closed form for axis-aligned rectangles = the general quadrature');
for (const [name, ps] of [['Beamfox triple Gaussian', BEAMFOX], ['100 keV double Gaussian', DG100]]) {
  const psf = psfFromSettings(ps), K = srCumulative(splitPSF(psf, { coarseCellNm: 400 }), true);
  let worst = 0, n = 0;
  for (let t = 0; t < 400; t++) {
    const x1 = rnd() * 200 - 100, y1 = rnd() * 200 - 100, w = 1 + rnd() * 120, h = 1 + rnd() * 120;
    const ccw = [[x1, y1], [x1 + w, y1], [x1 + w, y1 + h], [x1, y1 + h]], pts = rnd() < 0.5 ? ccw : ccw.slice().reverse();
    const px = x1 - 30 + rnd() * (w + 60), py = y1 - 30 + rnd() * (h + 60);
    SR_OPTIONS.rectClosedForm = true; const a = polygonSR(K, pts, px, py);
    SR_OPTIONS.rectClosedForm = false; const b = polygonSR(K, pts, px, py);
    worst = Math.max(worst, Math.abs(a - b) / K.total); n++;
  }
  SR_OPTIONS.rectClosedForm = true;
  check(`${name}: ${n} rectangles × points (inside, outside, on edges, either orientation) agree`, K.gauss && worst < 1e-7, `worst |Δ| ${worst.toExponential(1)} of the SR total (the quadrature's own error; the closed form is exact)`);
}

section('2D convolution (contiguous columns, skipped padding rows) = direct sum');
{
  const nx = 37, ny = 23, R = 5, NX = nextPow2(nx + 2 * R), NY = nextPow2(ny + 2 * R);
  const kf = (i, j) => Math.exp(-(i * i + 2 * j * j) / 9) * (1 + 0.1 * i);
  const field = Float32Array.from({ length: nx * ny }, () => rnd());
  const got = convolve(field, nx, ny, kernelSpectrum(kf, R, R, NX, NY));
  let worst = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let v = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const ii = i - di, jj = j - dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < ny) v += field[jj * nx + ii] * kf(di, dj); }
    worst = Math.max(worst, Math.abs(got[j * nx + i] - v));
  }
  check('FFT convolution matches the direct sum (asymmetric kernel, non-power-of-two field)', worst < 1e-5, `worst ${worst.toExponential(1)}`);
}

// a layout with everything the long range has to handle
function mixedLayout() {
  const lib = makeLibrary('MIX', 'TOP');
  lib.cells.DOT = makeCell('DOT'); lib.cells.DOT.shapes.push(makeRect(0, 0, 60, 60, 100), makeCircle(300, 0, 80, 100));
  const top = lib.cells.TOP;
  top.shapes.push(makeRect(0, 0, 8000, 8000, 100), makePoly([[12000, 0], [20000, 0], [12000, 6000]], 140), makeRect(-9000, 4000, 30, 3000, 100));
  for (const [cx, cy] of [[0, 12000], [3000, 12000]]) { const s = makeRect(cx, cy, 2000, 400, 100); s.groupId = 'fused'; top.shapes.push(s); }
  top.refs.push(makeRef('DOT', { x: -20000, y: -15000, cols: 40, rows: 30, colStep: [700, 0], rowStep: [0, 700] }));
  const ramp = makeRef('DOT', { x: 15000, y: -12000, cols: 6, rows: 4, colStep: [900, 100], rowStep: [-50, 900], rot: 30, mirrorX: true }); ramp.doseScale = 1.7; top.refs.push(ramp);
  return lib;
}

section('Long range: operator built once = re-rasterised doseAt');
for (const [name, ps] of [['Beamfox', BEAMFOX], ['100 keV', DG100]]) {
  const lib = mixedLayout(), project = { library: lib, psf: ps };
  const shapes = Object.values(lib.cells).flatMap((c) => c.shapes), key = new Map(shapes.map((s, i) => [s, i]));
  shapes.forEach((s) => { s.writeDose = 50 + 200 * rnd(); });
  const pts = Array.from({ length: 300 }, () => [-25000 + 50000 * rnd(), -20000 + 40000 * rnd()]);
  const ref = createEngine(project).doseAt(pts, 'longrange');
  const op = createEngine(project).lrOperator(pts, (s) => key.get(s));
  const got = op.apply(shapes.map((s) => s.writeDose));
  let worst = 0, scale = 0; for (let k = 0; k < pts.length; k++) { worst = Math.max(worst, Math.abs(got[k] - ref[k])); scale = Math.max(scale, Math.abs(ref[k])); }
  check(`${name}: 300 points over pads, a fused pair, arrays, a rotated mirrored dose-ramp array`, scale > 1 && worst / scale < 1e-5, `worst ${(worst / scale).toExponential(1)} of the largest value (${op.entries.toLocaleString()} coverage entries)`);
}

section('Whole correction: closed-form rectangles change no dose');
{
  const lib = mixedLayout();
  const run = (fast) => { SR_OPTIONS.rectClosedForm = fast; const r = fractureCorrect({ library: lib, psf: DG100 }, { fit: 'control', maxIter: 12 }); SR_OPTIONS.rectClosedForm = true; return r; };
  const a = run(true), b = run(false);
  const da = a.controls.map((c) => c.got), db = b.controls.map((c) => c.got);   // delivered at every control point, continuous
  let worst = 0; for (let k = 0; k < da.length; k++) worst = Math.max(worst, relErr(da[k], db[k]));
  check('delivered dose at every control point equal with the rectangle path on and off', da.length === db.length && da.length > 200 && worst < 1e-6, `${da.length} fragments, worst relative difference ${worst.toExponential(1)}`);
}

// a block of the heavy pattern's L-features: 100 × 200 nm bar + 100 × 100 nm square, 300 nm pitch
function lBlock(n = 14) {
  const lib = makeLibrary('L', 'TOP'), top = lib.cells.TOP;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * 300, y = j * 300;
    top.shapes.push(makeRect(x + 50, y + 100, 50, 100, 100), makeRect(x + 150, y + 150, 50, 50, 100));
  }
  return lib;
}
const edgeStats = (r) => { const e = r.controls.filter((c) => c.kind !== 'interior' && c.kind !== 'joint' && c.want < c.base * 0.75); let w = 0; for (const c of e) w = Math.max(w, Math.abs(c.got / c.want - 1)); return { n: e.length, worst: w }; };

section('Beamfox-style options: dose floor, edge equalization');
{
  const lib = lBlock();
  const full = fractureCorrect({ library: lib, psf: BEAMFOX }, { fit: 'control', maxIter: 60 });
  const band = fractureCorrect({ library: lib, psf: BEAMFOX }, { fit: 'control', maxIter: 60, interior: 'band' });
  const ef = edgeStats(full), eb = edgeStats(band);
  // Before the sliver fix these edges sat 57 % hot at the dose floor (the heavy pattern's 5 952
  // failing edges): sub-nm edge pieces between corner pieces could deliver no dose.
  check('dense 100 nm L-features: every edge reaches ½ with full interior targets (slivers absorbed)', ef.n > 500 && ef.worst < 0.05, `worst edge error ${(100 * ef.worst).toFixed(1)} % over ${ef.n} edge points`);
  const fi = full.controls.filter((c) => c.want >= c.base * 0.99), fiW = fi.reduce((m, c) => Math.max(m, Math.abs(c.got / c.want - 1)), 0);
  check('…and their interiors reach full dose too', fi.length > 0 && fiW < 0.05, `worst interior error ${(100 * fiW).toFixed(1)} % over ${fi.length} interior points`);
  check('edge equalization (interior band 0.75–1.5): the same edges reach ½', eb.worst < 0.05, `worst edge error ${(100 * eb.worst).toFixed(1)} %`);
  const interiors = band.controls.filter((c) => c.want >= c.base * 0.99), out = interiors.filter((c) => c.got < 0.75 * c.want * 0.97 || c.got > 1.5 * c.want * 1.03);
  check('and every interior stays inside its band (within the class rounding)', interiors.length > 0 && out.length === 0, `${interiors.length} interiors, ${out.length} outside`);
  const floored = fractureCorrect({ library: lib, psf: BEAMFOX }, { fit: 'control', maxIter: 30, minFactor: 0.93, maxFactor: 4 });
  const minW = Math.min(...floored.controls.map((c) => c.write)), maxW = Math.max(...floored.controls.map((c) => c.write));
  check('dose floor 0.93 and ceiling 4 respected (before class rounding)', minW >= 93 * 0.999 - 1e-9 && maxW <= 400 * 1.001, `writing doses ${minW.toFixed(1)}–${maxW.toFixed(1)} µC/cm²`);
  const def = fractureCorrect({ library: lib, psf: BEAMFOX }, { fit: 'control', maxIter: 60, minFactor: null, interior: 'full' });
  check('defaults unchanged: explicit defaults give the same doses as no options', def.controls.every((c, k) => c.write === full.controls[k].write));
}

process.exit(summary('G5P large-layout correction') ? 1 : 0);
