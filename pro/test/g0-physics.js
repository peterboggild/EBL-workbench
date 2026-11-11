// Gate G0 — physics core (DESIGN.md §9).
//   PSF normalisation, SR/LR split, notes values, Gaussian fit, table import round trip,
//   EBL Development simulator and Pattern Studio reproduced with their own code,
//   contrast curves of MNS v2 and EBL Dev reproduced.

import { check, relErr, section, summary, extractFromHtml } from './lib.js';
import { makeAnalyticPSF, makeAnalyticFor, fromPPSParams, gaussianTerms } from '../src/core/psf/analytic.js';
import { radialIntegral, psfAt, gaussAt, gaussLsfAt, psfToJSON, psfFromJSON, cumulative, makePSF, normalize } from '../src/core/psf/psf.js';
import { splitPSF } from '../src/core/psf/split.js';
import { fitGaussians } from '../src/core/psf/fit.js';
import { importTableText, psfToCSV, parseColumns, guessValueMode } from '../src/core/psf/table.js';
import { betaNm, forwardBroadeningNm, alphaNm, grunRangeNm, scaleDoseToEnergy, SUBSTRATES } from '../src/core/physics/scaling.js';
import { makeResist, fromDcGamma, remainingFraction, atEnergy, RESIST_PRESETS } from '../src/core/physics/resist.js';
import { erf, erfc } from '../src/core/math.js';

const SI100 = { alpha: 8.05, beta: 31200, eta: 0.7 };
const SI30 = { alpha: 9.7, beta: 4000, eta: 0.74 };
const TRIPLE = { alpha: 10, beta: 31200, eta: 0.7, gamma: 500, nu: 0.2 };

// ------------------------------------------------------------------
section('Special functions');
{
  const ref = [[0.1, 0.1124629160182849], [0.5, 0.5204998778130465], [1, 0.8427007929497149], [2, 0.9953222650189527], [3, 0.9999779095030014]];
  const worst = Math.max(...ref.map(([x, v]) => Math.abs(erf(x) - v)));
  check('erf against tabulated values', worst < 1e-14, `max error ${worst.toExponential(2)}`);
  const ec = erfc(5), ecRef = 1.5374597944280349e-12;
  check('erfc(5) tail accuracy', relErr(ec, ecRef) < 1e-12, `${ec}`);
}

// ------------------------------------------------------------------
section('Analytic PSF: normalisation and table accuracy');
for (const [name, p] of [['Si 100 keV', SI100], ['Si 30 keV', SI30], ['triple', TRIPLE]]) {
  const psf = makeAnalyticPSF(p);
  const I = radialIntegral(psf.r, psf.f);
  check(`${name}: ∫ 2πr f dr = 1`, Math.abs(I - 1) < 1e-6, `integral − 1 = ${(I - 1).toExponential(2)}`);
  let worst = 0;
  const f0 = gaussAt(psf.gauss, 0);
  for (let k = 0; k < 2000; k++) {
    const r = psf.r[0] * Math.pow(psf.r[psf.r.length - 1] / psf.r[0], Math.random());
    const ex = gaussAt(psf.gauss, r);
    if (ex > 1e-6 * f0) worst = Math.max(worst, relErr(psfAt(psf, r), ex));
  }
  check(`${name}: table interpolation within 1 % where f > 1e-6 f(0)`, worst < 0.01, `worst ${(worst * 100).toFixed(3)} %`);
}

// ------------------------------------------------------------------
section('Notes values (Eq. 2.16–2.18, 3.1, Figure 17)');
{
  check('β Si 100 keV = 31.2 µm (Owen)', Math.abs(betaNm(100, 'Si') - 31200) < 1e-6);
  check('β Si 50 keV = 9.5 µm (Owen)', Math.abs(betaNm(50, 'Si') - 9500) < 1e-6);
  check('β Si 20 keV = 2.0 µm (Owen)', Math.abs(betaNm(20, 'Si') - 2000) < 1e-6);
  check('β GaAs 100 keV = 11.1 µm (Boere)', Math.abs(betaNm(100, 'GaAs') - 11100) < 1e-6);
  const b30 = betaNm(30, 'Si');
  check('β Si 30 keV from Owen interpolation is ≈ 4 µm', b30 > 3500 && b30 < 4500, `${(b30 / 1000).toFixed(2)} µm (notes text says "ca 9 µm" — see findings)`);
  const table = [[100, 100, 0.9], [200, 100, 2.6], [300, 100, 4.7], [500, 100, 10.1], [100, 30, 5.5], [200, 30, 15.5], [300, 30, 28.5], [500, 30, 61]];
  // the notes' table is rounded to the digits shown (and prints 2.6 for 2.55 at 200 nm / 100 keV)
  const worst = Math.max(...table.map(([h, E, d]) => Math.abs(forwardBroadeningNm(h, E) - d) / Math.max(0.06, 0.005 * d)));
  check('forward broadening matches the lift-off example table (d = 0.9 (h/E)^1.5)', worst <= 1, `worst |Δ| / tolerance = ${worst.toFixed(2)}`);
  check('α at 100 keV, 100 nm resist ≈ 8 nm floor', Math.abs(alphaNm(100, 100) - 8.05) < 0.01, `${alphaNm(100, 100).toFixed(3)} nm`);
  check('Grün range Si 100 keV = 63 µm', Math.abs(grunRangeNm(100, SUBSTRATES.Si.rho) / 1000 - 63) < 0.5, `${(grunRangeNm(100, 2.33) / 1000).toFixed(1)} µm`);
  check('Grün range Si 30 keV = 7.6 µm', Math.abs(grunRangeNm(30, 2.33) / 1000 - 7.6) < 0.05, `${(grunRangeNm(30, 2.33) / 1000).toFixed(2)} µm`);
  check('D_c(100)/D_c(30) = 2.47 (Eq. 3.1)', Math.abs(scaleDoseToEnergy(1, 30, 100) - 2.47) < 0.005);
  const psf = makeAnalyticFor({ energyKeV: 100, substrate: 'Si' });
  check('makeAnalyticFor(Si, 100 keV) → β 31.2 µm, η 0.7', psf.fit.beta === 31200 && psf.fit.eta === 0.7);
}

// ------------------------------------------------------------------
section('Short/long-range split');
for (const [name, p] of [['Si 100 keV', SI100], ['triple (γ = 500 nm)', TRIPLE]]) {
  const psf = makeAnalyticPSF(p);
  const s = splitPSF(psf);
  let worst = 0, beyond = 0;
  const fmax = Math.max(...psf.f);
  for (let i = 0; i < psf.r.length; i++) {
    worst = Math.max(worst, Math.abs(s.sr.f[i] + s.lr.f[i] - psf.f[i]) / fmax);
    if (psf.r[i] > s.rMaxSR) beyond = Math.max(beyond, Math.abs(s.sr.f[i]));
  }
  check(`${name}: SR + LR reproduces the table`, worst < 1e-14, `max |SR+LR−f|/max f = ${worst.toExponential(2)}`);
  check(`${name}: SR is zero beyond 2·rSplit (${s.rMaxSR} nm)`, beyond === 0);
  const srExpect = psf.gauss.filter((t) => t.s < 2 * s.coarseCellNm).reduce((a, t) => a + t.w, 0);
  check(`${name}: SR integral = forward (+ mid-range) weight`, Math.abs(s.sr.integral - srExpect) < 1e-6, `${s.sr.integral.toFixed(8)} vs ${srExpect.toFixed(8)}`);
  check(`${name}: SR + LR integrals = 1`, Math.abs(s.sr.integral + s.lr.integral - 1) < 1e-6);
}
{
  const s = splitPSF(makeAnalyticPSF(SI100));
  check('notes example η = 0.7: forward share 1/1.7 = 58.8 %', Math.abs(s.sr.integral - 1 / 1.7) < 1e-6, `${(s.sr.integral * 100).toFixed(2)} %`);
}

// ------------------------------------------------------------------
section('Gaussian fit');
for (const [name, p] of [['Si 100 keV', SI100], ['Si 30 keV', SI30], ['GaAs 100 keV', { alpha: 8, beta: 11100, eta: 0.89 }]]) {
  const psf = makeAnalyticPSF(p);
  const fit = fitGaussians({ ...psf, gauss: null });
  const e = Math.max(relErr(fit.alpha, p.alpha), relErr(fit.beta, p.beta), relErr(fit.eta, p.eta));
  check(`${name}: double-Gaussian fit recovers α, β, η`, e < 1e-4, `α ${fit.alpha.toFixed(3)} β ${fit.beta.toFixed(1)} η ${fit.eta.toFixed(4)}, rms ${fit.rms.toExponential(1)}`);
}
{
  const psf = makeAnalyticPSF(TRIPLE);
  const fit = fitGaussians({ ...psf, gauss: null }, { triple: true });
  const e = Math.max(relErr(fit.alpha, 10), relErr(fit.beta, 31200), relErr(fit.eta, 0.7), relErr(fit.gamma, 500), relErr(fit.nu, 0.2));
  check('triple fit recovers α, β, η, γ, ν', e < 1e-3, `γ ${fit.gamma?.toFixed(1)} ν ${fit.nu?.toFixed(4)} rms ${fit.rms.toExponential(1)}`);
}
{
  // Monte-Carlo-like table: 3 % multiplicative noise, log bins from 2 nm, cut at 1e-7 of the peak.
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const clean = makeAnalyticPSF(SI100);
  const keep = [...clean.r.keys()].filter((i) => clean.r[i] >= 2 && clean.f[i] > 1e-12 * clean.f[0]);
  const noisy = makePSF({ r: keep.map((i) => clean.r[i]), f: keep.map((i) => clean.f[i] * (1 + 0.03 * gauss())) });
  const fit = fitGaussians(noisy);
  const e = Math.max(relErr(fit.alpha, SI100.alpha), relErr(fit.beta, SI100.beta), relErr(fit.eta, SI100.eta));
  check('fit on a noisy (3 %) table is within 5 %', e < 0.05, `α ${fit.alpha.toFixed(2)} β ${(fit.beta / 1000).toFixed(2)} µm η ${fit.eta.toFixed(3)}`);
}

// ------------------------------------------------------------------
section('Table import round trip');
{
  const psf = makeAnalyticPSF(SI100);
  const { psf: back, guess } = importTableText(psfToCSV(psf));
  let worst = 0;
  for (let i = 0; i < psf.r.length; i++) worst = Math.max(worst, relErr(back.f[i], psf.f[i]));
  check('analytic → CSV → import reproduces the table', worst < 1e-8, `worst ${worst.toExponential(2)}`);
  check('value mode guessed as per-area', guess.mode === 'per-area' && guess.confident);

  const dEdr = Array.from(psf.r, (r, i) => `${r / 1000}\t${2 * Math.PI * r * psf.f[i]}`).join('\n');
  const g2 = guessValueMode(Array.from(psf.r), Array.from(psf.r).map((r, i) => 2 * Math.PI * r * psf.f[i]));
  check('dE/dr column is flagged as not per-area', g2.mode !== 'per-area');
  const { psf: b2 } = importTableText(dEdr, { rUnit: 'um', valueMode: 'per-radius' });
  let w2 = 0;
  for (let i = 0; i < psf.r.length; i++) w2 = Math.max(w2, relErr(b2.f[i], psf.f[i]));
  check('dE/dr in µm, tab-separated → per-radius import reproduces f', w2 < 1e-8, `worst ${w2.toExponential(2)}`);

  // Annulus counts on contiguous log bins (geometric edges), exact from the analytic
  // cumulative energy C(r) = Σ w (1 − e^{-r²/s²}), as a log-binned Monte Carlo would write them.
  const Cx = (r) => psf.gauss.reduce((a, t) => a + t.w * (1 - Math.exp(-(r * r) / (t.s * t.s))), 0);
  const centres = [];
  for (let i = 0; i < psf.r.length; i += 4) centres.push(psf.r[i]);
  const edge = (k) => (k === 0 ? centres[0] * Math.sqrt(centres[0] / centres[1])
    : k === centres.length ? centres[k - 1] * Math.sqrt(centres[k - 1] / centres[k - 2])
    : Math.sqrt(centres[k - 1] * centres[k]));
  const counts = centres.map((_, k) => Cx(edge(k + 1)) - Cx(edge(k)));
  const ann = centres.map((r, i) => `${r};${String(counts[i]).replace('.', ',')}`).join('\n');
  const { columns } = parseColumns(ann);
  check('European CSV (semicolon, decimal comma) parses', columns.length === 2 && relErr(columns[1][40], counts[40]) < 1e-14);
  const { psf: b3 } = importTableText(ann, { valueMode: 'per-annulus', binEdges: 'geometric', doNormalize: false });
  let w3 = 0;
  for (let i = 0; i < b3.r.length; i++) if (b3.r[i] > 80 && b3.r[i] < 62400) w3 = Math.max(w3, relErr(b3.f[i], gaussAt(psf.gauss, b3.r[i])));
  check('log-binned annulus counts → per-annulus import (geometric edges) ≈ f over 10α–2β (bin average = centre value where f is smooth)', w3 < 0.01, `worst ${(w3 * 100).toFixed(3)} %`);
  const I3 = radialIntegral(b3.r, b3.f);
  check('… and the imported table integrates to the binned total', Math.abs(I3 - counts.reduce((a, c) => a + c, 0)) < 0.01, `∫ = ${I3.toFixed(5)}`);
  const J = psfFromJSON(psfToJSON(psf));
  check('*.psf.json round trip', J.r.length === psf.r.length && J.f.every((v, i) => v === psf.f[i]) && J.gauss.length === 2);
  const n = normalize(makePSF({ r: psf.r, f: psf.f.map((v) => 2 * v) }));
  check('normalise reports the factor it applied', Math.abs(n.meta.integralBeforeNormalise - 2) < 1e-6 && n.warnings.length === 1);
}

// ------------------------------------------------------------------
section('EBL Development simulator reproduced with its own code (a ≡ α, b ≡ β)');
{
  const E = extractFromHtml('EBL Development simulator.html',
    ['lsfDouble', 'nextPow2', 'fftTables', 'fft', 'ifft', 'makePsfKernel', 'kernelSpectrum', 'psfConvolve', 'makePattern', 'linspace', 'zeros'],
    ['const _fftTables = new Map();', 'let _kerSpec = { key:null, reH:null, imH:null };']);
  const terms = gaussianTerms({ alpha: 10, beta: 1000, eta: 0.3 });
  let w = 0;
  for (let x = -5000; x <= 5000; x += 7.3) w = Math.max(w, relErr(gaussLsfAt(terms, x), E.lsfDouble(x, 10, 1.0, 0.3)));
  check('line spread function identical to EBL Dev lsfDouble', w < 1e-12, `worst ${w.toExponential(2)}`);

  for (const c of [
    { a: 10, b: 1.0, eta: 0.3, L: 200, p: 400, n: 5, fov: 2 },
    { a: 26.7, b: 9.0, eta: 0.7, L: 100, p: 300, n: 9, fov: 4 },
  ]) {
    // computeInternal() of the sim, without the DOM
    let dx = Math.max(0.1, Math.min(c.a / 8, c.L / 12));
    const b_nm = c.b * 1000, L_sim = c.fov * 1000 + 8 * b_nm;
    let N = Math.max(1024, Math.ceil(L_sim / dx));
    if (N > (1 << 20)) { N = 1 << 20; dx = L_sim / N; }
    const xs = E.linspace(N, -L_sim / 2, L_sim / 2);
    const patt = E.makePattern(xs, c.L, c.p, c.n);
    const ker = E.makePsfKernel(xs[1] - xs[0], c.a, b_nm, 1 / (1 + c.eta), c.eta / (1 + c.eta));
    const dose = E.psfConvolve(patt, ker, 'k');
    // Core: exact erf convolution of the same sampled pattern (runs of 1s, edges halfway between samples)
    const T = gaussianTerms({ alpha: c.a, beta: b_nm, eta: c.eta });
    const h = xs[1] - xs[0], runs = [];
    for (let i = 0; i < N; i++) if (patt[i] && !patt[i - 1]) { let j = i; while (patt[j + 1]) j++; runs.push([xs[i] - h / 2, xs[j] + h / 2]); }
    let worst = 0, peak = 0;
    for (let i = 0; i < N; i++) {
      if (Math.abs(xs[i]) > c.fov * 500) continue;
      let v = 0;
      for (const [x0, x1] of runs) for (const t of T) v += t.w * 0.5 * (erf((xs[i] - x0) / t.s) - erf((xs[i] - x1) / t.s));
      worst = Math.max(worst, Math.abs(v - dose[i] / 1));
      peak = Math.max(peak, v);
    }
    check(`dose profile a=${c.a} nm b=${c.b} µm η=${c.eta}, ${c.n}×${c.L} nm lines`, worst / peak < 0.01, `max |Δ| = ${(100 * worst / peak).toFixed(3)} % of peak`);
  }
}

// ------------------------------------------------------------------
section('Pattern Studio reproduced with its own code (α = √2 σ_PPS)');
{
  const P = extractFromHtml('Pattern Studio.html', ['erf', 'gaussKernel'],
    ['const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));']);
  const pps = { alpha: 8, beta: 30000, eta: 0.7 };          // PPS defaults at 100 keV, Si (σ, nm)
  const ours = fromPPSParams(pps);
  let w = 0;
  for (let d = -40; d <= 40; d += 0.37) {
    const ppsEdge = 0.5 * (1 - P.erf(d / (pps.alpha * Math.SQRT2)));     // alphaTermAt
    const coreEdge = 0.5 * erfc(d / ours.alpha);                          // half-plane, notes convention
    w = Math.max(w, Math.abs(ppsEdge - coreEdge));
  }
  check('forward edge term: PPS erf(d/(σ√2)) = core erfc(d/α)', w < 3e-7, `max |Δ| = ${w.toExponential(2)} (PPS erf approximation ~1.5e-7)`);
  const sigCells = 2.5;                                                   // PPS cell ≈ β/2.5
  const K = P.gaussKernel(sigCells);
  const lsf = Array.from({ length: K.k.length }, (_, i) => Math.exp(-((i - K.rad) ** 2) / ((Math.SQRT2 * sigCells) ** 2)));
  const s = lsf.reduce((a, b) => a + b, 0);
  const wk = Math.max(...lsf.map((v, i) => Math.abs(v / s - K.k[i]) / K.k[K.rad]));
  check('backscatter kernel: PPS gaussKernel(σ) = core LSF with β = √2 σ', wk < 1e-6, `max |Δ| = ${wk.toExponential(2)}`);
  check('PPS default β (σ = 30 µm) is 42.4 µm in notes units', Math.abs(ours.beta - 42426.4) < 0.1, `${(ours.beta / 1000).toFixed(1)} µm vs notes 31.2 µm`);
}

// ------------------------------------------------------------------
section('Contrast curves (MNS v2 and EBL Dev)');
{
  const D = extractFromHtml('EBL Development simulator.html', ['clamp', 'smoothstep01', 'T_of_D_positive']);
  let w = 0;
  for (const smooth of [0, 0.5, 2.5]) for (const gamma of [1.5, 5, 9]) {
    const r = fromDcGamma(300, gamma, { smooth });
    for (let k = 0; k < 400; k++) {
      const dose = 10 * Math.pow(100, k / 399);
      w = Math.max(w, Math.abs(D.T_of_D_positive(dose, 1, 300, gamma, smooth) - remainingFraction(r, dose)));
    }
  }
  check('EBL Dev T_of_D_positive reproduced (Dc ≡ D100)', w < 1e-12, `max |Δ| = ${w.toExponential(2)}`);

  // MNS v2 doDevelop l.2245-2258, transcribed (the function itself needs the voxel grid)
  const mns = (dose, gamma, d100, scumNm, thick, positive) => {
    const D0 = d100 * Math.pow(10, -1 / gamma), scumFrac = thick > 0 ? Math.min(0.9, Math.max(0, scumNm) / thick) : 0;
    let t;
    if (dose <= 0 || dose <= D0) t = 1;
    else { const lg = Math.log10(dose); const tBase = Math.max(0, 1 - gamma * (lg - Math.log10(D0))); t = Math.max(tBase, scumFrac * Math.exp(-6 * Math.max(0, lg - Math.log10(d100)))); }
    return positive ? t : 1 - t;
  };
  let wm = 0;
  for (const [name, p] of Object.entries(RESIST_PRESETS)) {
    const r = makeResist({ D100: p.D100, gamma: p.gamma, tone: p.tone, scumNm: p.scumNm, thicknessNm: 120 });
    for (let k = 0; k < 400; k++) {
      const dose = 5 * Math.pow(400, k / 399);
      wm = Math.max(wm, Math.abs(mns(dose, p.gamma, p.D100, p.scumNm, 120, p.tone === 'positive') - remainingFraction(r, dose)));
    }
  }
  check('MNS v2 contrast curve with scum tail reproduced for all 7 presets', wm < 1e-12, `max |Δ| = ${wm.toExponential(2)}`);
  const r30 = makeResist({ D100: 100, gamma: 5, energyKeV: 30 });
  check('resist at 100 keV: D100 × 2.47 (Eq. 3.1)', Math.abs(atEnergy(r30, 100).D100 / 100 - 2.466) < 0.01);
}

process.exitCode = summary('G0 physics') ? 1 : 0;
