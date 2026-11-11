// Gate G10 — the Analysis core (core/analysis/cd.js) against closed forms and synthetic dose tests.
//
// A long line has an exact edge dose (Σ wᵢ ½ erf(w/sᵢ) for a Gaussian PSF), so the dose to size and
// the edge slope can be checked to 10⁻³. The rest: the drawn width from the designed step, a dose
// window that brackets ±tolerance, two lines that merge at high dose, the PSF split into terms that
// recombine exactly, the proximity effect in the right order (dense < grating edge < isolated), and
// the calibration getting D₁₀₀ and η back from widths computed with known values — or saying that
// one feature size cannot fix η.

import { check, section, summary, relErr } from './lib.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { makeLibrary, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { gaussianTerms } from '../src/core/psf/analytic.js';
import { erf } from '../src/core/math.js';
import { probeProfiles, doseForWidth, doseWindow, edgeSlope, cdAt, runAt, commonWindow, termPSF, combine, calibrate } from '../src/core/analysis/cd.js';

const PSF = { mode: 'manual', model: 'double', alpha: 8, beta: 31200, eta: 0.7 };
const terms = gaussianTerms({ alpha: 8, beta: 31200, eta: 0.7 });
const queryOf = (eng) => async (pts, scs) => { const o = {}; for (const sc of scs) o[sc.key] = eng.doseAt(pts, sc.field); return o; };
const project = (shapes, refs = [], cells = {}) => { const L = makeLibrary('T'); L.cells[L.top].shapes.push(...shapes); L.cells[L.top].refs.push(...refs); Object.assign(L.cells, cells); return { library: L, psf: PSF }; };
const D100 = 450;

section('A long line: closed forms');
const w = 1000;
const P1 = project([makeRect(0, 0, w / 2, 100000, 100)]);
const R = await probeProfiles({ a: [-3000, 0], b: [3000, 0] }, [{ key: 'd', field: 'delivered' }], queryOf(createEngine(P1)));
check('drawn width from the designed step (bisected edges)', Math.abs(R.drawn.width - w) < 1e-3 && Math.abs(R.ref) < 1e-3, `${R.drawn.width.toFixed(6)} nm`);
const pEdge = terms.reduce((a, t) => a + t.w * 0.5 * erf(w / t.s), 0);
const toSize = doseForWidth(R.s, R.profiles.d, D100, w, R.ref).dose;
check('dose to size = D₁₀₀ / Σ wᵢ ½ erf(w/sᵢ)', relErr(toSize, D100 / pEdge) < 1e-3, `${toSize.toFixed(2)} vs ${(D100 / pEdge).toFixed(2)} µC/cm²`);
const slope = edgeSlope(R.s, R.profiles.d, toSize, D100, R.ref);
const exactSlope = terms.reduce((a, t) => a + t.w / (Math.sqrt(Math.PI) * t.s) * (1 - Math.exp(-((w / t.s) ** 2))), 0) / pEdge;
check('edge log-slope = (Σ wᵢ (1 − e^(−(w/sᵢ)²)) / (√π sᵢ)) / p', relErr(slope.left, exactSlope) < 2e-3 && relErr(slope.right, exactSlope) < 2e-3, `${slope.left.toFixed(5)} vs ${exactSlope.toFixed(5)} /nm`);
const win = doseWindow(R.s, R.profiles.d, D100, w, 0.1, R.ref);
const cdLo = cdAt(R.s, R.profiles.d, win.lo, D100, R.ref).cd, cdHi = cdAt(R.s, R.profiles.d, win.hi, D100, R.ref).cd;
// the upper edge can be a jump: a wide isolated line widens slowly until the backscatter foot
// crosses D₁₀₀, then all at once — the window ends there
const cdBelowHi = cdAt(R.s, R.profiles.d, win.hi * 0.999, D100, R.ref).cd;
check('the dose window brackets ±10 % of the width (the upper edge may be a jump)', Math.abs(cdLo - 0.9 * w) < 0.05 && cdBelowHi <= 1.1 * w + 0.05 && cdHi >= 1.1 * w - 0.05 && win.lo < toSize && toSize < win.hi, `${cdLo.toFixed(2)} nm at ${win.lo.toFixed(0)}; ${cdBelowHi.toFixed(0)} → ${cdHi.toFixed(0)} nm at ${win.hi.toFixed(0)} µC/cm²`);
check('below the clearing dose nothing develops', cdAt(R.s, R.profiles.d, 100, D100, R.ref).cd === 0);
check('runAt interpolates the crossings', (() => { const r = runAt([0, 1, 2, 3, 4], [0, 1, 3, 1, 0], 2, 2); return Math.abs(r.left - 1.5) < 1e-12 && Math.abs(r.right - 2.5) < 1e-12; })());

section('Two lines 20 nm apart: they merge');
const P2 = project([makeRect(-60, 0, 50, 50000, 100), makeRect(60, 0, 50, 50000, 100)]);
const R2 = await probeProfiles({ a: [-2000, 0], b: [2000, 0] }, [{ key: 'd', field: 'delivered' }], queryOf(createEngine(P2)));
const w2 = doseWindow(R2.s, R2.profiles.d, D100, 100, 0.9, R2.ref, R2.others);      // +90 %: wider than the 120 nm at which they meet
check('the target is the line under the probe centre\'s nearest feature', Math.abs(R2.drawn.width - 100) < 1e-3, `${R2.drawn.width.toFixed(3)} nm`);
check('the window stops where the lines merge', w2.mergeDose != null && w2.hi === w2.mergeDose && cdAt(R2.s, R2.profiles.d, w2.mergeDose * 1.001, D100, R2.ref, R2.others).merged && !cdAt(R2.s, R2.profiles.d, w2.mergeDose * 0.99, D100, R2.ref, R2.others).merged, `merge at ${w2.mergeDose?.toFixed(0)} µC/cm²`);

section('The proximity effect: the same 50 nm line in four surroundings');
const line = (x) => makeRect(x, 0, 25, 50000, 100);
const P3 = project([line(-150000), line(150000), makeRect(150000 + 25 + 200 + 15000, 0, 15000, 15000, 100)],
  [makeRef('LINE', { x: -50000, cols: 1001, colStep: [100, 0] })], { LINE: { name: 'LINE', shapes: [line(0)], refs: [] } });
const E3 = createEngine(P3), q3 = queryOf(E3);
const probe = (x) => ({ a: [x - 425, 0], b: [x + 425, 0] });
const where = { dense: 0, edge: -50000, isolated: -150000, pad: 150000 };
const dts = {};
for (const [k, x] of Object.entries(where)) { const r = await probeProfiles(probe(x), [{ key: 'd', field: 'delivered' }], q3); dts[k] = doseForWidth(r.s, r.profiles.d, D100, 50, r.ref).dose; }
check('dense grating < grating edge < isolated, and beside the pad < isolated', dts.dense < dts.edge && dts.edge < dts.isolated && dts.pad < dts.isolated, JSON.stringify(Object.fromEntries(Object.entries(dts).map(([k, v]) => [k, +v.toFixed(0)]))));
// backscatter share: the dense line sits in a 50 % filled square ≫ β/3, the isolated one alone
const predicted = (() => { const f = terms[0].w * 0.5 * erf(50 / 8); const back = terms[1].w * 0.5 * erf(50000 / 31200) ** 2; return D100 / (f + back); })();
check('the dense line\'s dose ≈ D₁₀₀ / (forward edge + half the backscatter of a filled square)', relErr(dts.dense, predicted) < 0.08, `${dts.dense.toFixed(0)} vs ≈ ${predicted.toFixed(0)}`);
const wins = [];
for (const x of Object.values(where)) { const r = await probeProfiles(probe(x), [{ key: 'd', field: 'delivered' }], q3); wins.push(doseWindow(r.s, r.profiles.d, D100, 50, 0.05, r.ref)); }
check('at ±5 % no single dose prints all four', commonWindow(wins) === null);

section('Calibration');
const tP = (t) => termPSF({ s: t.s, kind: 'gauss', label: t.label }, 31200);
const items = [];
for (const x of [where.dense, where.isolated, where.pad]) {
  const r = await probeProfiles(probe(x), [{ key: 'fwd', field: 'delivered' }], async (pts, scs) => {
    const o = {}; for (const sc of scs) o[sc.key] = (sc.key === '__designed' ? E3 : createEngine(P3, { psfObject: tP(terms[0]) })).doseAt(pts, sc.field === 'designed' ? 'designed' : 'delivered'); return o; });
  const back = Float64Array.from(createEngine(P3, { psfObject: tP(terms[1]) }).doseAt(Array.from(r.s, (s) => [x + s, 0]), 'delivered'), (v) => v / 100);
  items.push({ s: r.s, ref: r.ref, P: { fwd: r.profiles.fwd, back } });
}
const full = Float64Array.from(E3.doseAt(Array.from(items[0].s, (s) => [where.dense + s, 0]), 'delivered'), (v) => v / 100);
const rec = combine(items[0].P, 0.7);
check('the PSF\'s terms, computed apart, recombine into the full profile', full.every((v, i) => Math.abs(v - rec[i]) < 1e-8), `max |Δ| ${Math.max(...full.map((v, i) => Math.abs(v - rec[i]))).toExponential(1)}`);
const trueD = 380, trueEta = 0.55;
for (const it of items) it.meas = [700, 850, 1000, 1200, 1500].map((B) => ({ dose: B, cd: cdAt(it.s, combine(it.P, trueEta), B, trueD, it.ref).cd })).filter((m) => m.cd > 0);
const fit = calibrate(items, { D100: 450, eta: 0.7 });
check('D₁₀₀ and η recovered from isolated, dense and pad-side widths', relErr(fit.D100, trueD) < 0.01 && relErr(fit.eta, trueEta) < 0.03 && fit.etaDetermined === true, `D₁₀₀ ${fit.D100.toFixed(1)} (380), η ${fit.eta.toFixed(3)} (0.55), rms ${fit.rms.toFixed(3)} nm; η ±25 %: ${fit.etaCheck.rmsAt.lower.toFixed(2)} / ${fit.etaCheck.rmsAt.higher.toFixed(2)} nm`);
const one = calibrate([{ ...items[1] }], { D100: 450, eta: 0.7 });
check('one isolated line fixes D₁₀₀ but cannot fix η — and says so', one.etaDetermined === false, `η moved by 25 %: rms ${one.etaCheck.rmsAt.lower.toFixed(2)} / ${one.etaCheck.rmsAt.higher.toFixed(2)} nm`);
const onlyD = calibrate(items, { D100: 450, eta: trueEta, fitEta: false });
check('with η fixed, D₁₀₀ alone', relErr(onlyD.D100, trueD) < 0.005 && onlyD.eta === trueEta, onlyD.D100.toFixed(2));

process.exitCode = summary('G10 analysis') ? 1 : 0;
