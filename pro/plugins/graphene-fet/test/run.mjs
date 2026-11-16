// Gate checks for the Graphene FET core: physics against analytic results, the FEM against geometry,
// the device reader against known stacks.   node test/run.mjs
import fs from 'node:fs';
import { createFabEngine } from '../src/core/ebw.js';
import { extractDevice } from '../src/core/device.js';
import { analyseFab, sampleChip, G0_4, E } from '../src/core/fabmodel.js';
import { createChipSession, sweepSchedule } from '../src/core/measure.js';
import { squaresBetween } from '../src/core/fem.js';
import { sheetConductivity, densityFromQ, fermiEnergyEV } from '../src/core/transport.js';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
const load = (f) => JSON.parse(fs.readFileSync(new URL('../examples/' + f, import.meta.url), 'utf8'));
function build(rec) { const e = createFabEngine(); const flow = e.replay(rec.substrate, rec.steps); return extractDevice(e, flow); }
const EPS0 = 8.8541878128e-12;
const probesAt = (dev, list) => Object.fromEntries(Object.entries(list).map(([k, [e, fx, fz]]) => { const [x0, z0, x1, z1] = dev.electrodes[e].bb; return [k, { x: (x0 + fx * (x1 - x0 + 1)) * dev.h, z: (z0 + fz * (z1 - z0 + 1)) * dev.h, e }]; }));

console.log('Graphene FET gates');
// ---------------------------------------------------------------- physics
{
  const chip = sampleChip({ central: analyseFab({ steps: [] }, { belowMain: 5, aboveMain: 0, electrodes: [] }).central, sub: 'SiO2' }, 'X');
  check('σ(n = 0) is σ_min (puddle density solved for it)', near(sheetConductivity(0, chip), chip.sigmaMin, 1e-9), `${(sheetConductivity(0, chip) / G0_4).toFixed(4)} vs ${(chip.sigmaMin / G0_4).toFixed(4)} ·4e²/h`);
  const n = 3e16, sig = sheetConductivity(n, chip), mat = 1 / (1 / (E * chip.mu * Math.hypot(n, chip.n0)) + chip.rhoLA + chip.rhoShort);
  check('Matthiessen: σ = [1/(eμ_C√(n²+n₀²)) + ρ_LA + ρ_sr]⁻¹', near(sig, mat, 1e-12));
  const muC = 1e-4 / (1 / chip.muParts.imp + 1 / chip.muParts.corr + 1 / chip.muParts.spp);
  check('Matthiessen: 1/μ_C = Σ 1/μᵢ', near(chip.mu, muC, 1e-12));
  check('ρ_LA ≈ 50 Ω (μ_LA 1.3·10⁵ cm²/Vs at 10¹² cm⁻²)', chip.rhoLA > 35 && chip.rhoLA < 70, `${chip.rhoLA.toFixed(1)} Ω`);
  const C = 3.837e-4, q = 5e16, nn = densityFromQ(q, C), back = nn + (C / (E * E)) * fermiEnergyEV(nn) * E;
  check('quantum capacitance: n + C·E_F(n)/e² = q', near(back, q, 1e-9));
  check('E_F at 10¹² cm⁻² ≈ 0.117 eV', near(fermiEnergyEV(1e16), 0.1167, 0.01), `${fermiEnergyEV(1e16).toFixed(4)} eV`);
}
// ---------------------------------------------------------------- the two-terminal example
const two = build(load('two-terminal.json'));
{
  check('two-terminal: device passes its checks', two.ok, two.checks.filter((c) => c.level !== 'ok').map((c) => c.title).join(', '));
  check('two-terminal: two electrodes on one graphene piece', two.electrodes.length === 2 && two.electrodes.every((e) => e.touches));
  const Cexp = (EPS0 * 3.9) / 90e-9;
  check('C_g of 90 nm SiO₂', near(two.capMedian, Cexp, 0.005), `${(two.capMedian * 1e5).toFixed(3)} nF/cm²`);
  const nsq = squaresBetween(two, 0, 1);
  check('FEM squares = gap / width (900 nm / 1600 nm)', near(nsq, 900 / 1600, 0.01), nsq.toFixed(4));
  check('breakdown ≈ 90 V (1 V/nm × 90 nm)', near(two.vbdNom, 90, 0.02), two.vbdNom.toFixed(1));
}
// ---------------------------------------------------------------- measurement physics
{
  const fab = analyseFab(load('two-terminal.json'), two);
  const chip = { ...sampleChip(fab, 'GATE'), alpha: 0 };   // no traps: the peak sits at the static Dirac point
  const S = createChipSession(two, chip);
  const w = S.wire(probesAt(two, { S: [0, 0.3, 0.5], D: [1, 0.7, 0.5], V1: [0, 0.6, 0.2], V2: [1, 0.4, 0.8] }));
  S.hold(0, 1);
  const L = S.solveAt(w);
  const Iout = -S.fem.reaction(w.D.nodes);
  check('current conservation: I(S) = −I(D)', near(L.I1, Iout, 1e-5), `${L.I1.toExponential(4)} vs ${Iout.toExponential(4)}`);
  const VD0 = (E * chip.nImp) / two.capMedian;
  let best = null;
  for (let v = VD0 - 6; v <= VD0 + 6; v += 0.1) { S.hold(v, 0.01); const r = S.solveAt(w); if (!best || r.I1 < best.I) best = { v, I: r.I1 }; }
  check('no traps: resistance peak at V_D = e·n_imp/C (± 1 V, contacts shift it a little)', Math.abs(best.v - VD0) < 1.0, `peak ${best.v.toFixed(2)} V, V_D ${VD0.toFixed(2)} V`);
  // hysteresis direction (charge transfer): backward Dirac point above forward
  const chip2 = sampleChip(fab, 'GATE'), S2 = createChipSession(two, chip2), w2 = S2.wire(probesAt(two, { S: [0, 0.3, 0.5], D: [1, 0.7, 0.5] }));
  const pts = sweepSchedule({ start: -30, stop: 30, step: 0.5, sweeps: 1, loop: true });
  S2.hold(-30, 5);
  const rec = pts.map((p) => { S2.hold(p.Vg, 0.2); const r = S2.read(w2, { mode: 'V', value: 0.01, compliance: 1 }); return { ...p, R: r.Vsd / r.I }; });
  const pk = (d) => rec.filter((r) => r.dir === d).reduce((a, b) => (b.R > a.R ? b : a)).Vg;
  check('hysteresis: Dirac point sweeping down lies above sweeping up', pk(-1) > pk(1) + 0.5, `up ${pk(1)} V, down ${pk(-1)} V`);
  // breakdown: soft (a leak path, gate current) or hard (dead); find a chip of each kind
  const wiring3 = (S) => S.wire(probesAt(two, { S: [0, 0.3, 0.5], D: [1, 0.7, 0.5] }));
  let soft = null, hard = null;
  for (let k = 0; k < 40 && !(soft && hard); k++) {
    const S3 = createChipSession(two, sampleChip(fab, 'BD' + k));
    S3.hold(S3.vbd * 1.02, 0.01);
    if (S3.bd.state === 'soft' && !soft) soft = S3; if (S3.bd.state === 'hard' && !hard) hard = S3;
  }
  check('past the breakdown voltage the dielectric breaks (soft or hard)', !!soft && !!hard);
  const fA = createChipSession(two, sampleChip(fab, 'GATE')).fieldAt(50);
  check('field in the dielectric = C·V_g/(ε₀ε)', near(fA.worst.E, (two.capMedian * 50) / (EPS0 * 3.9), 1e-9), `${(fA.worst.E / 1e8).toFixed(2)} MV/cm`);
  if (soft) {
    const w = wiring3(soft);
    soft.hold(10, 0.01); const r = soft.read(w, { mode: 'V', value: 0.01, compliance: 1e-3 });
    check('soft breakdown: a gate current flows (≈ g·V_g)', Math.abs(r.IG) > 0.5 * soft.bd.g * 10 && Math.abs(r.IG) < 1.5 * soft.bd.g * 10, `I_G ${r.IG.toExponential(2)} A, g ${soft.bd.g.toExponential(2)} S`);
    const zero = soft.read(w, { mode: 'V', value: 0, compliance: 1e-3 });
    check('… and part of it reaches the source: I ≠ 0 at V_SD = 0', Math.abs(zero.I) > 1e-11, `${zero.I.toExponential(2)} A`);
    const g0 = soft.bd.g; soft.hold(soft.vbd * 0.97, 5);
    check('… and the path grows under a high field (progressive breakdown)', soft.bd.g > g0 * 2 || soft.bd.state === 'hard', `${g0.toExponential(1)} → ${soft.bd.g.toExponential(1)} S (${soft.bd.state})`);
  }
  if (hard) check('hard breakdown: the chip is dead, readings refused', hard.read(wiring3(hard), { mode: 'V', value: 0.01, compliance: 1e-3 }).broken === true);
}
// ---------------------------------------------------------------- four-probe on the bar
{
  const hb = build(load('hall-bar.json'));
  check('bar: four electrodes, all on the graphene', hb.electrodes.length === 4 && hb.electrodes.every((e) => e.touches));
  const fab = analyseFab(load('hall-bar.json'), hb);
  check('bar: the descum before the metal is seen (clean contacts)', fab.cleanContacts === true);
  const pr = probesAt(hb, { S: [0, 0.3, 0.5], D: [3, 0.7, 0.5], V1: [1, 0.5, 0.8], V2: [2, 0.5, 0.8] });
  const R = (rhoCmul) => { const chip = sampleChip(fab, 'BAR'); chip.rhoC *= rhoCmul; const S = createChipSession(hb, chip); const w = S.wire(pr); S.hold(-20, 1); const L = S.solveAt(w); return { R2: 1 / L.I1, R4: (L.v1 - L.v2) / L.I1 }; };
  const a = R(1), b = R(10);
  check('four-probe R does not depend on the contact resistance', near(b.R4, a.R4, 0.01), `${a.R4.toFixed(1)} Ω vs ${b.R4.toFixed(1)} Ω with ρc × 10`);
  check('two-probe R does', b.R2 > a.R2 * 2, `${(a.R2 / 1e3).toFixed(2)} kΩ → ${(b.R2 / 1e3).toFixed(2)} kΩ`);
}
// ---------------------------------------------------------------- high-k stack
{
  const rec = load('two-terminal.json');
  rec.steps[0] = { type: 'deposit', params: { material: 'SIO2', thickness: 10, method: 'directional' } };
  rec.steps.splice(1, 0, { type: 'deposit', params: { material: 'HFO2', thickness: 20, method: 'conformal' } });
  const d = build(rec);
  const Cexp = EPS0 / (10e-9 / 3.9 + 20e-9 / 18);
  check('SiO₂ 10 nm + HfO₂ 20 nm: 1/C = Σ t/(ε₀ε)', near(d.capMedian, Cexp, 0.01), `${(d.capMedian * 1e5).toFixed(1)} vs ${(Cexp * 1e5).toFixed(1)} nF/cm²`);
  const vbd = Math.min((1e9 * EPS0 * 3.9) / Cexp, (0.5e9 * EPS0 * 18) / Cexp);
  check('breakdown from the weakest layer of the stack', near(d.vbdNom, vbd, 0.02), `${d.vbdNom.toFixed(1)} V vs ${vbd.toFixed(1)} V`);
  const fab = analyseFab(rec, d);
  check('graphene on HfO₂ is treated as a high-k substrate', fab.sub === 'highk' && fab.central.muSpp === 40000);
}
console.log(`\nGraphene FET: ${pass} passed, ${fail} failed — ${fail ? 'FAILURES' : 'ALL CLEAR'}`);
process.exit(fail ? 1 : 0);
