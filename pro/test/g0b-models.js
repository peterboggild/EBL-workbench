// Gate G0b — the extra PSF models (triple Gaussian, double Gaussian + exponential) and the
// fit-to-table mode. Closed forms are checked against brute-force integration; the exposure
// engine against numeric integration of the exponential term over rectangles, with the term in
// the short range (100 keV) and in the long range (30 keV).

import { check, relErr, section, summary } from './lib.js';
import { makeAnalyticPSF, gaussianTerms, MODELS } from '../src/core/psf/analytic.js';
import { radialIntegral, termsCumulative, termAt, cumulative, makePSF } from '../src/core/psf/psf.js';
import { splitPSF } from '../src/core/psf/split.js';
import { fitGaussians } from '../src/core/psf/fit.js';
import { srCumulative, polygonSR } from '../src/core/exposure/shortrange.js';
import { psfFromSettings, psfLabel } from '../src/core/psf/settings.js';
import { psfToCSV, importTableText } from '../src/core/psf/table.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect, toLocal, outlineWorld } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { wienerCorrection } from '../src/core/pec/wiener.js';
import { defaultPsfSettings } from '../src/core/project.js';
import { erf } from '../src/core/math.js';

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const R = (a, b) => a + (b - a) * rnd();
const um = (v) => v * 1000;

const GE100 = { alpha: 8.05, beta: 31200, eta: 0.7, gamma: 300, nu: 0.15, model: 'gauss-exp' };
const GE30 = { alpha: 9.7, beta: 3990, eta: 0.74, gamma: 1500, nu: 0.2, model: 'gauss-exp' };
const TG100 = { alpha: 8.05, beta: 31200, eta: 0.7, gamma: 400, nu: 0.1, model: 'triple' };

// Brute-force dose of a rectangle (local frame) under an exponential term: midpoint rule on a
// grid fine against both the decay length and the distance to the point.
function expRectDose(s, w, gam, x, y) {
  const [u, v] = toLocal(s, x, y);
  const stepX = Math.min(gam / 12, (2 * s.hw) / 60), stepY = Math.min(gam / 12, (2 * s.hh) / 60);
  const nx = Math.ceil((2 * s.hw) / stepX), ny = Math.ceil((2 * s.hh) / stepY);
  const dx = (2 * s.hw) / nx, dy = (2 * s.hh) / ny, k = w / (2 * Math.PI * gam * gam);
  let sum = 0;
  for (let j = 0; j < ny; j++) {
    const py = -s.hh + (j + 0.5) * dy - v;
    for (let i = 0; i < nx; i++) {
      const px = -s.hw + (i + 0.5) * dx - u;
      sum += Math.exp(-Math.hypot(px, py) / gam);
    }
  }
  return k * sum * dx * dy;
}
const gaussRectDose = (s, t, x, y) => {
  const [u, v] = toLocal(s, x, y);
  return t.w * 0.25 * (erf((s.hw - u) / t.s) + erf((s.hw + u) / t.s)) * (erf((s.hh - v) / t.s) + erf((s.hh + v) / t.s));
};
const exactDose = (shapes, terms, x, y) => shapes.reduce((a, s) => a + (s.writeDose ?? s.dose) * terms.reduce((b, t) => b + (t.kind === 'exp' ? expRectDose(s, t.w, t.s, x, y) : gaussRectDose(s, t, x, y)), 0), 0);

// ------------------------------------------------------------------
section('Models: normalisation and closed forms');
for (const [name, p] of [['gauss-exp 100 keV', GE100], ['gauss-exp 30 keV', GE30], ['triple 100 keV', TG100]]) {
  const psf = makeAnalyticPSF(p);
  const I = radialIntegral(psf.r, psf.f);
  check(`${name}: ∫ 2πr f dr = 1`, Math.abs(I - 1) < 1e-6, `integral − 1 = ${(I - 1).toExponential(2)}; ${psf.gauss.length} terms, model ${psf.meta.model}`);
  const C = cumulative(psf.r, psf.f);
  let worst = 0;
  for (let i = 10; i < psf.r.length; i += 25) worst = Math.max(worst, Math.abs(termsCumulative(psf.gauss, psf.r[i]) - C[i]));
  check(`${name}: closed-form cumulative energy = numeric (trapezoid on the log grid)`, worst < 1e-4, `max |Δ| ${worst.toExponential(2)}`);
}
{
  const t = gaussianTerms(GE100).find((q) => q.kind === 'exp');
  check('exponential term carries the weight ν/(1+η+ν)', Math.abs(t.w - 0.15 / 1.85) < 1e-12 && t.s === 300);
  // brute-force radial integral of the exponential term alone
  let s = 0, r = 0, dr = 0.005;
  while (r < 25 * t.s) { const m = r + dr / 2; s += 2 * Math.PI * m * termAt(t, m) * dr; r += dr; dr = Math.max(0.005, r / 2000); }
  check('exponential term integrates to its weight (brute force, midpoint rule)', relErr(s, t.w) < 1e-4, `${s.toFixed(6)} vs ${t.w.toFixed(6)}`);
}

// ------------------------------------------------------------------
section('Split and exact short range with an exponential term');
{
  const psf = makeAnalyticPSF(GE100);
  const sp = splitPSF(psf, { coarseCellNm: 31200 / 8 });
  check('100 keV: exponential (γ = 0.3 µm) lands in the short range', sp.sr.terms.some((t) => t.kind === 'exp') && sp.lr.terms.length === 1);
  check('rSplit follows the exponential reach (8 γ = 2.4 µm)', Math.abs(sp.rSplit - 2400) < 1e-9, `${sp.rSplit} nm`);
  let worst = 0;
  const fmax = Math.max(...psf.f);
  for (let i = 0; i < psf.r.length; i++) worst = Math.max(worst, Math.abs(sp.sr.f[i] + sp.lr.f[i] - psf.f[i]) / fmax);
  check('SR + LR reproduces the table', worst < 1e-14, worst.toExponential(2));
  const K = srCumulative(sp, true);
  let w2 = 0;
  for (let k = 0; k < 12; k++) {
    const s = makeRect(0, 0, R(30, 600), R(30, 600), 1);
    s.rot = R(0, 90);
    const poly = outlineWorld(s);
    for (let q = 0; q < 3; q++) {
      const x = R(-1.3, 1.3) * s.hw, y = R(-1.3, 1.3) * s.hh;
      const ref = sp.sr.terms.reduce((a, t) => a + (t.kind === 'exp' ? expRectDose(s, t.w, t.s, x, y) : gaussRectDose(s, t, x, y)), 0);
      w2 = Math.max(w2, Math.abs(polygonSR(K, poly, x, y) - ref));
    }
  }
  check('polar edge integral with the exponential cumulative = brute force (36 points)', w2 < 2e-4, `max |Δ| ${w2.toExponential(2)} (unit dose; midpoint rule limits the reference)`);
  const sp30 = splitPSF(makeAnalyticPSF(GE30), { coarseCellNm: 3990 / 8 });
  check('30 keV: exponential (γ = 1.5 µm ≥ 2h = 1 µm) lands in the long range', sp30.lr.terms.some((t) => t.kind === 'exp'));
}

// ------------------------------------------------------------------
section('Fits');
{
  const psf = makeAnalyticPSF(GE100);
  const fit = fitGaussians({ ...psf, gauss: null }, { model: 'gauss-exp' });
  const e = Math.max(relErr(fit.alpha, 8.05), relErr(fit.beta, 31200), relErr(fit.eta, 0.7), relErr(fit.gamma, 300), relErr(fit.nu, 0.15));
  check('gauss-exp fit recovers α, β, η, γ, ν', e < 1e-3, `γ ${fit.gamma.toFixed(1)} ν ${fit.nu.toFixed(4)} rms ${fit.rms.toExponential(1)}`);
  const wrong = fitGaussians({ ...psf, gauss: null }, { model: 'triple' });
  check('a triple Gaussian cannot fit the exponential tail as well', wrong.rms > 5 * fit.rms, `rms triple ${wrong.rms.toExponential(1)} vs gauss-exp ${fit.rms.toExponential(1)}`);
  const tg = makeAnalyticPSF(TG100);
  const f2 = fitGaussians({ ...tg, gauss: null }, { model: 'triple' });
  check('triple fit recovers its parameters', Math.max(relErr(f2.gamma, 400), relErr(f2.nu, 0.1)) < 1e-3, `γ ${f2.gamma.toFixed(1)} ν ${f2.nu.toFixed(4)}`);
  check('MODELS: three Gaussian models plus PLG and spline (tables), with short names', Object.keys(MODELS).length === 5 && MODELS['gauss-exp'].short === 'DG+exp' && Object.values(MODELS).filter((m) => !m.table).length === 3);
}

// ------------------------------------------------------------------
section('Settings: manual models and fit-to-table');
{
  const base = defaultPsfSettings();
  const man = psfFromSettings({ ...base, mode: 'manual', model: 'gauss-exp', alpha: 8, beta: 30000, eta: 0.7, gamma: 250, nu: 0.1 });
  check('manual gauss-exp has an exponential term', man.gauss.some((t) => t.kind === 'exp') && man.meta.model === 'gauss-exp');
  const dbl = psfFromSettings({ ...base, mode: 'manual', model: 'double', alpha: 8, beta: 30000, eta: 0.7, gamma: 250, nu: 0.1 });
  check('switching the model to double drops the mid-range term even if γ, ν are set', dbl.gauss.length === 2);
  // a table (noisy) → fitted model used in closed form
  const csv = psfToCSV(makeAnalyticPSF(GE100));
  const { psf: tab } = importTableText(csv);
  const tableSt = { ...base, mode: 'table', table: { r: Array.from(tab.r), f: Array.from(tab.f), meta: { file: 'mc.csv' }, model: 'gauss-exp', useFit: false } };
  const asTable = psfFromSettings(tableSt);
  check('table mode without useFit: table with a fit attached', !asTable.gauss && asTable.fit.model === 'gauss-exp');
  const asFit = psfFromSettings({ ...tableSt, table: { ...tableSt.table, useFit: true } });
  check('useFit: exact terms, source "fit", label says so', !!asFit.gauss && asFit.meta.source === 'fit' && /fit of mc.csv/.test(psfLabel(asFit)), psfLabel(asFit));
  check('fit-to-table recovers the generating γ within 1 %', relErr(asFit.fit.gamma, 300) < 0.01, `${asFit.fit.gamma.toFixed(1)} nm`);
}

// ------------------------------------------------------------------
section('Exposure engine with an exponential term');
const lib = makeLibrary();
const shapes = [
  makeRect(um(40), um(100), um(25), um(25), 100),
  ...[0, 1, 2].map((i) => makeRect(um(110 + 6 * i), um(100), um(1.5), um(20), 100)),
  makeRect(um(170), um(100), um(0.25), um(20), 100),
];
lib.cells.TOP.shapes.push(...shapes);
for (const [name, p] of [['100 keV (exp in short range)', GE100], ['30 keV (exp in long range)', GE30]]) {
  const eng = createEngine({ library: lib, psf: { ...defaultPsfSettings(), mode: 'manual', ...p } });
  const terms = eng.psf.gauss;
  const pts = [[um(40), um(100)], [um(65), um(100)], [um(66), um(100)], [um(70), um(100)], [um(111.5), um(100)], [um(113), um(100)], [um(170), um(100)], [um(170.25), um(100)], [um(171), um(100)], [um(150), um(100)]];
  const t0 = performance.now();
  const got = eng.doseAt(pts);
  const ms = performance.now() - t0;
  let worst = 0, at = null;
  pts.forEach((q, k) => { const e = Math.abs(got[k] - exactDose(shapes, terms, ...q)); if (e > worst) { worst = e; at = q; } });
  check(`${name}: delivered dose within 1 % of the nominal dose (10 points)`, worst <= 1, `max |Δ| ${worst.toFixed(3)} µC/cm² at (${(at[0] / 1000).toFixed(2)}, ${(at[1] / 1000).toFixed(0)}) µm; ${ms.toFixed(0)} ms`);
  const grid = { x0: um(0), y0: um(60), dx: 500, nx: 400, ny: 80 };
  const ras = eng.raster(grid, 'delivered');
  // cell centres, so the raster value and the point value refer to the same place
  const cells = [[80, 60], [200, 70], [300, 50], [40, 20]];
  const sample = cells.map(([i, j]) => [grid.x0 + (i + 0.5) * grid.dx, grid.y0 + (j + 0.5) * grid.dx]);
  const pv = eng.doseAt(sample);
  const w2 = Math.max(...cells.map(([i, j], k) => Math.abs(ras[j * grid.nx + i] - pv[k])));
  check(`${name}: raster path (FFT kernel with the exponential) agrees with the point path away from edges`, w2 < 1, `max |Δ| ${w2.toFixed(3)} µC/cm²`);
}
{
  // Wiener with the exponential transfer function: delivered = write ⊗ PSF must hold on the raster
  const eng = createEngine({ library: lib, psf: { ...defaultPsfSettings(), mode: 'manual', ...GE30 } });
  const grid = { x0: um(-20), y0: um(60), dx: 1000, nx: 256, ny: 64 };
  const w = wienerCorrection(eng, grid, { lambda: 0.01 });
  const i = Math.floor((um(40) - grid.x0) / grid.dx) + 32 * grid.nx;
  check('Wiener with exponential H: delivered ≈ target inside the pad', Math.abs(w.delivered[i] / w.target[i] - 1) < 0.03, `${w.delivered[i].toFixed(1)} vs ${w.target[i].toFixed(1)}`);
}

process.exitCode = summary('G0b PSF models') ? 1 : 0;
