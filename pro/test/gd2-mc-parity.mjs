// DSW gate D2: the native Monte Carlo against the JS one (EBL Workbench/DSW-PLUGIN-PLAN.md, P1).
// No host needed: the native side is test\mctest.exe from the plugin bundle, built by its
// test\build.ps1 (EBW_MCTEST overrides the path). Skips when it is not built.
//
//   1. same batches, same seeds: how many batches come out bit-identical (libm's log/exp may
//      differ from V8's in the last bit, after which a trajectory diverges)
//   2. thread count does not change the result: 1 thread and all threads give identical sums
//   3. statistics: η_BSE, resist energy, η by history and the radial profile agree within errors
//   4. speed: electrons per second, JS one thread vs native one thread vs native all threads
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch, addAggregate, summary, radialProfile, transportPayload } from '../src/core/mc/result.js';
import { PHYSICS_LEGACY } from '../src/core/mc/physics.js';
import { check, section, summary as gateSummary } from './lib.js';

const EXE = process.env.EBW_MCTEST || path.join(os.tmpdir(), 'ebw-dsw-stage', 'mctest.exe');
if (!fs.existsSync(EXE)) { console.log(`GD2 MC parity: SKIPPED — ${EXE} not built (run the bundle's test\\build.ps1)`); process.exit(0); }

const CASES = [
  { name: '100 keV, 100 nm PMMA on Si (the PSF tab default)', cfg: { E0: 100, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 }, per: 400, batches: 120 },
  { name: '30 keV, PMMA / SiO2 / Si', cfg: { E0: 30, layers: [{ mat: 'PMMA', thickness: 150 }, { mat: 'SiO2', thickness: 300 }, { mat: 'Si', thickness: Infinity }], rMax: 1e5 }, per: 1000, batches: 60 },
  { name: '20 keV, HSQ on Au, beam blur 5 nm', cfg: { E0: 20, beamA: 5, layers: [{ mat: 'HSQ', thickness: 60 }, { mat: 'Au', thickness: Infinity }], rMax: 5e4 }, per: 1000, batches: 60 },
  { name: '50 keV, legacy physics (no secondaries)', cfg: { E0: 50, layers: [{ mat: 'PMMA', thickness: 200 }, { mat: 'Si', thickness: Infinity }], rMax: 1e5, physics: PHYSICS_LEGACY }, per: 1000, batches: 60 },
];
const SEED = 7;
const tmp = path.join(os.tmpdir(), 'ebw-mc-parity.json');
const native = (per, from, count, threads) => JSON.parse(execFileSync(EXE, [tmp, String(per), String(SEED), String(from), String(count), String(threads)], { maxBuffer: 1 << 28 }).toString());

for (const C of CASES) {
  section(C.name);
  const t = createTransport(C.cfg);
  fs.writeFileSync(tmp, JSON.stringify(transportPayload(t)));

  // 1. same trajectories: every batch takes exactly as many steps and backscatters exactly as
  //    many electrons as in JS, and the tallies agree to rounding (libm's log/pow may differ
  //    from V8's in the last bit; a different trajectory would change the step count)
  let same = 0, exact = 0, worstTr = 0;
  const K = 12;
  for (let b = 0; b < K; b++) {
    const js = t.runBatch(20, SEED, b), nv = native(20, b, 1, 1);
    let mx = 0;
    for (let k = 0; k < js.tally.length; k++) { const a = js.tally[k], c = nv.sum[k]; if (a || c) mx = Math.max(mx, Math.abs(a - c) / Math.max(Math.abs(a), Math.abs(c))); }
    if (js.bsCount === nv.bsCount && js.trCount === nv.trCount && js.steps === nv.steps && mx < 1e-9) same++;
    if (mx === 0) exact++;
    worstTr = Math.max(worstTr, mx);
  }
  check('every batch follows the same trajectories as in JS (same seeds)', same === K, `${same} of ${K} batches: same steps and counts, tallies within ${worstTr.toExponential(1)} (${exact} bit-identical)`);

  // 2. threads do not change the answer
  const a1 = native(C.per, 0, 16, 1), aN = native(C.per, 0, 16, 0);
  check('1 thread and all threads give the same sums', JSON.stringify(a1.sum) === JSON.stringify(aN.sum) && a1.steps === aN.steps, `${aN.threads} threads`);

  // 3 + 4. statistics and speed: the same batches both ways
  const accJ = makeAccumulator(t), accN = makeAccumulator(t);
  let t0 = performance.now();
  for (let b = 0; b < C.batches; b++) addBatch(accJ, t.runBatch(C.per, SEED, b));
  const msJ = performance.now() - t0;
  const n1 = native(C.per, 0, Math.min(C.batches, 24), 1);
  const nN = native(C.per, 0, C.batches, 0);
  addAggregate(accN, nN);
  const sJ = summary(accJ), sN = summary(accN), N = accJ.n;
  const zEta = Math.abs(sJ.eta_BSE - sN.eta_BSE) / Math.sqrt((2 * Math.max(sJ.eta_BSE, 1e-3) * (1 - sJ.eta_BSE)) / N);
  check('η_BSE agrees within 4σ', zEta < 4, `JS ${sJ.eta_BSE.toFixed(4)}, native ${sN.eta_BSE.toFixed(4)} (${zEta.toFixed(1)}σ, ${N.toLocaleString()} e⁻ each)`);
  const rE = Math.abs(sJ.resistEnergyPerElectron / sN.resistEnergyPerElectron - 1);
  check('resist energy per electron agrees within 2 %', rE < 0.02, `JS ${sJ.resistEnergyPerElectron.toFixed(4)}, native ${sN.resistEnergyPerElectron.toFixed(4)} keV`);
  if (sJ.etaHistory != null) {
    const rH = Math.abs(sJ.etaHistory / sN.etaHistory - 1);
    check('η by history agrees within 5 %', rH < 0.05, `JS ${sJ.etaHistory.toFixed(4)}, native ${sN.etaHistory.toFixed(4)}`);
  }
  // radial profile per decade of r, energy with its error from the batch spread
  const pj = radialProfile(accJ), pn = radialProfile(accN);
  let worst = 0, where = '';
  for (let d = -1; d <= 5; d++) {
    let ej = 0, en = 0, vj = 0, vn = 0;
    for (let i = 0; i < pj.length; i++) {
      if (pj[i].r1 < 10 ** d || pj[i].r1 >= 10 ** (d + 1)) continue;
      ej += pj[i].energy; en += pn[i].energy;
      if (Number.isFinite(pj[i].rel)) vj += (pj[i].rel * pj[i].energy) ** 2;
      if (Number.isFinite(pn[i].rel)) vn += (pn[i].rel * pn[i].energy) ** 2;
    }
    if (ej <= 0 || en <= 0) continue;
    const z = Math.abs(ej - en) / Math.sqrt(vj + vn || 1e-300);
    if (z > worst) { worst = z; where = `r ${10 ** d}–${10 ** (d + 1)} nm: JS ${ej.toExponential(3)}, native ${en.toExponential(3)}`; }
  }
  check('radial profile agrees decade by decade within 4σ', worst < 4, `worst ${worst.toFixed(1)}σ (${where})`);
  const rJ = N / (msJ / 1000), r1 = n1.n / n1.seconds, rN = nN.n / nN.seconds;
  console.log(`  speed: JS ${Math.round(rJ).toLocaleString()} e⁻/s · native 1 thread ${Math.round(r1).toLocaleString()} (${(r1 / rJ).toFixed(1)}×) · native ${nN.threads} threads ${Math.round(rN).toLocaleString()} (${(rN / rJ).toFixed(1)}×)`);
  check('native one thread is at least as fast as JS one thread', r1 >= rJ, `${(r1 / rJ).toFixed(2)}×`);
}
process.exitCode = gateSummary('GD2 MC parity') ? 1 : 0;
