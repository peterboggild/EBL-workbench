// Gate checks for the 2D FET core (graphene, hBN/graphene/hBN, MoS₂): physics against analytic results, the FEM against geometry,
// the device reader against known stacks.   node test/run.mjs
import fs from 'node:fs';
import { createFabEngine } from '../src/core/ebw.js';
import { extractDevice } from '../src/core/device.js';
import { analyseFab, sampleChip, drawContacts, contactGrade, G0_4, E } from '../src/core/fabmodel.js';
import { createChipSession, sweepSchedule } from '../src/core/measure.js';
import { squaresBetween } from '../src/core/fem.js';
import { sheetConductivity, densityFromQ, fermiEnergyEV, tmdState, KT_EV } from '../src/core/transport.js';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
const load = (f) => JSON.parse(fs.readFileSync(new URL('../examples/' + f, import.meta.url), 'utf8'));
function build(rec) { const e = createFabEngine(); const flow = e.replay(rec.substrate, rec.steps); return extractDevice(e, flow); }
const EPS0 = 8.8541878128e-12;
const probesAt = (dev, list) => Object.fromEntries(Object.entries(list).map(([k, [e, fx, fz]]) => { const [x0, z0, x1, z1] = dev.electrodes[e].bb; return [k, { x: (x0 + fx * (x1 - x0 + 1)) * dev.h, z: (z0 + fz * (z1 - z0 + 1)) * dev.h, e }]; }));

console.log('2D FET gates');
// ---------------------------------------------------------------- physics
{
  const chip = sampleChip({ central: analyseFab({ steps: [] }, { belowMain: 5, aboveMain: 0, electrodes: [] }).central, sub: 'SiO2' }, 'X');
  check('σ(n = 0) is σ_min (puddle density solved for it)', near(sheetConductivity(0, chip), chip.sigmaMin, 1e-9), `${(sheetConductivity(0, chip) / G0_4).toFixed(4)} vs ${(chip.sigmaMin / G0_4).toFixed(4)} ·4e²/h`);
  const n = 3e16, sig = sheetConductivity(n, chip), mat = 1 / (1 / (E * chip.mu * Math.hypot(n, chip.n0, chip.nth)) + chip.rhoLA + chip.rhoShort);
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
// ---------------------------------------------------------------- MoS₂: the semiconductor model
{
  const C = (EPS0 * 3.9) / 90e-9, chip = { dos: 2 * 0.45 * 4.177e18, dit: 3e16 };
  const A = C / E + chip.dit, q = 4e16, t = tmdState(q, C, chip);
  check('MoS₂ charge balance: g·kT·ln(1+e^{ψ/kT}) + (C/e + D_it)·ψ = q', near(chip.dos * KT_EV * Math.log1p(Math.exp(t.psi / KT_EV)) + A * t.psi, q, 1e-9) && near(t.n, chip.dos * KT_EV * Math.log1p(Math.exp(t.psi / KT_EV)), 1e-12));
  const deep = tmdState(-3e17, C, chip);
  check('far negative gate: holes hold E_F at the valence-band edge, inside the gap', deep.psi > -1.95 && deep.psi < -1.7 && deep.n < 1, `E_F − E_c = ${deep.psi.toFixed(3)} eV`);
  check('above threshold nearly all the gate charge is in the band (n ≈ q)', t.n > 0.97 * q && t.n < 1.1 * q, `${(t.n / q).toFixed(3)}`);
  const a = tmdState(-2e16, C, chip), b = tmdState(-2.2e16, C, chip);
  const ssNum = ((0.2e16 * E) / C) / Math.log10(a.n / b.n), ssExp = Math.LN10 * KT_EV * (1 + (E * chip.dit) / C);
  check('subthreshold swing = ln10·(kT/e)·(1 + e·D_it/C)', near(ssNum, ssExp, 0.01), `${(ssNum * 1000).toFixed(0)} vs ${(ssExp * 1000).toFixed(0)} mV/decade`);
  const ideal = tmdState(-1e15, C, { ...chip, dit: 0 }), ideal2 = tmdState(-1.1e15, C, { ...chip, dit: 0 });
  check('… 60 mV/decade without interface traps', near(((0.1e15 * E) / C) / Math.log10(ideal.n / ideal2.n), 0.0595, 0.01));
  check('2D density of states of a monolayer: 3.76·10¹⁴ eV⁻¹cm⁻²', near(chip.dos / 1e4, 3.76e14, 0.01));
}
const mos2Rec = load('mos2-transistor.json');
const buildR = (rec) => { const e = createFabEngine(); const flow = e.replay(rec.substrate, rec.steps); return extractDevice(e, flow, rec); };
{
  const d = buildR(mos2Rec), fab = analyseFab(mos2Rec, d), chip = sampleChip(fab, 'TEST');
  check('MoS₂ example: a TMD device that passes its checks', d.kind === 'tmd' && d.ok && d.chLayers === 1 && fab.kind === 'tmd' && chip.kind === 'tmd', d.checks.filter((c) => c.level !== 'ok').map((c) => c.title).join(', '));
  check('MoS₂ mobility by Matthiessen, tens of cm²/Vs on SiO₂', near(chip.muCm2, 1 / (1 / chip.muParts.imp + 1 / chip.muParts.ph + 1 / chip.muParts.spp + 1 / chip.muParts.sr), 1e-12) && chip.muCm2 > 5 && chip.muCm2 < 40, `${chip.muCm2.toFixed(1)} cm²/Vs`);
  check('MoS₂ is n-type: donors put the threshold at negative V_g', chip.nD > 0 && chip.nImp === -chip.nD);
  check('no O₂ plasma before the metal: said to be right for MoS₂', fab.cleanContacts === false && fab.reasons.some((r) => /right for MoS₂/.test(r.text)));
  const S = createChipSession(d, chip), wiring = S.wire(probesAt(d, { S: [0, 0.3, 0.5], D: [1, 0.7, 0.5] }));
  const sw = { start: -30, stop: 30, step: 0.5, dwell: 0.2, sweeps: 1, loop: true };
  S.hold(sw.start, 5);
  const pts = sweepSchedule(sw).map((p) => { S.hold(p.Vg, sw.dwell); const r = S.read(wiring, { mode: 'V', value: 0.1, compliance: 1e-4 }); return { ...p, I: r.I, G: r.I / r.Vsd, nCh: r.nCh, EF: r.EFch }; });
  const vth = [1, -1].map((dir) => { const leg = pts.filter((p) => p.dir === dir); let b = null; for (let i = 2; i < leg.length - 2; i++) { const gm = (leg[i + 2].G - leg[i - 2].G) / (leg[i + 2].Vg - leg[i - 2].Vg); if (gm > 0 && (!b || gm > b.gm)) b = { gm, vth: leg[i].Vg - leg[i].G / gm }; } return b; });
  const Ion = Math.max(...pts.map((p) => Math.abs(p.I))), Ioff = Math.max(5e-12, Math.min(...pts.map((p) => Math.abs(p.I))));
  check('MoS₂ sweep: the transistor switches off by more than 10⁴', Ion / Ioff > 1e4, `on ${Ion.toExponential(1)} A, off ${Ioff.toExponential(1)} A`);
  check('… threshold near −e·n_D/C on the way up', Math.abs(vth[0].vth - (-E * chip.nD) / d.capMedian) < 4, `${vth[0].vth.toFixed(1)} V vs ${((-E * chip.nD) / d.capMedian).toFixed(1)} V`);
  check('… hysteresis: the threshold is higher on the way down', vth[1].vth > vth[0].vth + 0.5, `${vth[0].vth.toFixed(1)} → ${vth[1].vth.toFixed(1)} V`);
  const nsq = squaresBetween(d, 0, 1), muFE = ((nsq * vth[0].gm) / d.capMedian) * 1e4;
  check('… two-probe μ_FE below the true mobility (Schottky contacts), but not far', muFE < chip.muCm2 && muFE > 0.4 * chip.muCm2, `${muFE.toFixed(1)} vs ${chip.muCm2.toFixed(1)} cm²/Vs`);
  check('… the Fermi level is in the gap when off and at the band edge when on', pts[0].EF < -0.2 && pts[0].EF > -1.8 && Math.max(...pts.map((p) => p.EF)) > -0.08 && Math.max(...pts.map((p) => p.EF)) < 0.1, `${pts[0].EF.toFixed(2)} … ${Math.max(...pts.map((p) => p.EF)).toFixed(3)} eV`);
  // the same recipe with an O₂ descum before the metal, and with a thicker flake
  const o2 = JSON.parse(JSON.stringify(mos2Rec)); o2.steps.splice(o2.steps.findIndex((s) => s.type === 'deposit' && s.params.material === 'AU'), 0, { type: 'descum', params: { time: 10, rate: 0.5, grSecPerML: 30 } });
  const fabO2 = analyseFab(o2, buildR(o2));
  check('O₂ plasma on the contact areas harms a MoS₂ monolayer (ρc × 3 against × 1.5 for scum)', near(fabO2.central.rhoC / fab.central.rhoC, 2, 1e-9) && fabO2.reasons.some((r) => /MoO₃/.test(r.text)));
  const few = JSON.parse(JSON.stringify(mos2Rec)); few.steps.find((s) => s.type === 'transfer_2d').params.layerThick = 4;
  const dFew = buildR(few), fabFew = analyseFab(few, dFew);
  check('4 nm of MoS₂: 6 layers, indirect gap 1.3 eV, 6 valleys, higher mobility', dFew.chLayers === 6 && fabFew.central.eg === 1.3 && fabFew.central.gv === 6 && fabFew.central.muImp > 2 * fab.central.muImp, `${dFew.chLayers} layers`);
}
// ---------------------------------------------------------------- hBN/graphene/hBN, and what is refused
{
  const rec = load('hbn-graphene-hbn.json'), d = buildR(rec), fab = analyseFab(rec, d), chip = sampleChip(fab, 'TEST');
  check('hBN/graphene/hBN example: graphene, encapsulated, passes its checks', d.kind === 'graphene' && d.ok && fab.sub === 'encapsulated', d.checks.filter((c) => c.level !== 'ok').map((c) => c.title).join(', '));
  check('… every electrode is an edge contact', d.electrodes.length === 4 && d.electrodes.every((e) => e.touches && e.edgeUm > 0.1 && e.contactUm2 === 0), d.electrodes.map((e) => e.edgeUm.toFixed(2)).join(' '));
  check('… gate stack hBN 12 nm / SiO₂ 90 nm in series', near(d.capMedian, EPS0 / (12e-9 / 3.5 + 90e-9 / 3.9), 0.01));
  check('… almost undoped, almost no hysteresis', Math.abs(chip.nImp) < 4e15 && chip.alpha < 0.02);
  check('… the size limit matters: mean free path ~ channel width', chip.lc > 2e-7 && chip.rhoSizeRef > chip.rhoLA && chip.muEffRef < 0.6 * chip.muCm2 && chip.muEffRef > 1e4, `width ${(chip.lc * 1e9).toFixed(0)} nm, ρ_size ${chip.rhoSizeRef.toFixed(0)} Ω, μ ${chip.muEffRef.toFixed(0)} against ${chip.muCm2.toFixed(0)} cm²/Vs`);
  check('… the Dirac point is thermal: no puddles left, σ above σ_min, n_th ≈ 8·10¹⁰ cm⁻²', chip.n0 === 0 && near(chip.nth, 8.0e14, 0.02) && near(sheetConductivity(0, chip), chip.sigmaDirac, 1e-9) && chip.sigmaDirac > 2 * chip.sigmaMin && chip.sigmaDirac < 10 * chip.sigmaMin, `${(chip.sigmaDirac / G0_4).toFixed(2)}·4e²/h = ${(1 / chip.sigmaDirac).toFixed(0)} Ω per square`);
  check('… edge contacts dope only the edge', fab.central.lambdaNm === 20 && Math.abs(fab.central.pUnder12) === 0.5);
  const chipOx = sampleChip(analyseFab(load('two-terminal.json'), two), 'TEST');
  check('graphene on SiO₂: puddles outnumber the thermal carriers, σ(0) = σ_min exactly', chipOx.n0 > 2 * chipOx.nth && near(sheetConductivity(0, chipOx), chipOx.sigmaMin, 1e-9) && near(chipOx.sigmaDirac, chipOx.sigmaMin, 1e-9));
  check('graphene on SiO₂: the size limit is negligible', chipOx.rhoSizeRef < 0.05 / (E * 1e16 * chipOx.mu), `${chipOx.rhoSizeRef.toFixed(1)} Ω of ${(1 / (E * 1e16 * chipOx.mu)).toFixed(0)} Ω`);
  const S = createChipSession(d, chip), wiring = S.wire(probesAt(d, { S: [0, 0.3, 0.5], D: [3, 0.7, 0.5], V1: [1, 0.5, 0.8], V2: [2, 0.5, 0.8] }));
  S.hold(-20, 5); let rmax = null;
  for (let v = -20; v <= 20; v += 0.5) { S.hold(v, 0.2); const r = S.read(wiring, { mode: 'I', value: 1e-7, compliance: 2 }); const R4 = r.V12 / r.I; if (!rmax || R4 > rmax.R4) rmax = { R4, v }; }
  check('… four-probe sweep: Dirac point within 2 V of zero', Math.abs(rmax.v) <= 2, `${rmax.v} V, R4 ${(rmax.R4 / 1e3).toFixed(2)} kΩ`);

  const hyb = load('two-terminal.json'); hyb.steps.splice(2, 0, { type: 'transfer_2d', params: { material: 'MOS2', flakeSize: 1200, layerThick: 1 } });
  const dh = buildR(hyb);
  check('graphene with MoS₂ on top: recognised as a heterostructure and refused', dh.kind === 'hybrid' && !dh.ok && dh.hybridUm2 > 0 && dh.checks.some((c) => c.level === 'fail' && /not yet capable of handling more complex systems/.test(c.text)));
  const multi = load('two-terminal.json'); multi.steps.find((s) => s.type === 'transfer_2d').params.layerThick = 3;
  const dm = buildR(multi);
  check('3 nm of graphene: measured as a monolayer, with a warning', dm.ok && dm.chLayers > 1 && dm.checks.some((c) => c.level === 'warn' && /Few-layer graphene/.test(c.title)));
}
// ---------------------------------------------------------------- bad contacts
{
  const all = []; for (let k = 0; k < 4000; k++) all.push(...drawContacts('S' + k, 4, 0.1));
  const bad = all.filter((q) => q !== 1), open = bad.filter((q) => q === 0), frac = bad.length / all.length;
  check('about one contact in ten is bad; of those roughly one in seven has no contact', frac > 0.085 && frac < 0.115 && open.length / bad.length > 0.1 && open.length / bad.length < 0.2 && bad.every((q) => q === 0 || (q < 0.21 && q > 3e-5)), `${(100 * frac).toFixed(1)} % bad, ${(100 * open.length / bad.length).toFixed(0)} % of them open`);
  check('with bad contacts switched off every contact is as made, and the rest of the chip is the same', drawContacts('X', 4, 0).every((q) => q === 1) && sampleChip(analyseFab(load('two-terminal.json'), two), 'X', { nElec: 2, pBad: 0.1 }).nImp === sampleChip(analyseFab(load('two-terminal.json'), two), 'X').nImp);
  check('grades: good, poor, very poor, open', contactGrade(1) === 'good' && contactGrade(0.05) === 'poor' && contactGrade(1e-3) === 'very poor' && contactGrade(0) === 'open');
  const fab = analyseFab(load('two-terminal.json'), two), bias = { mode: 'V', value: 0.01, compliance: 1e-3 };
  const R2 = (cq) => { const chip = sampleChip(fab, 'TEST'); chip.contactQ = cq; const S = createChipSession(two, chip); S.hold(20, 1); const r = S.read(S.wire(probesAt(two, { S: [0, 0.3, 0.5], D: [1, 0.7, 0.5] })), bias); return r.Vsd / r.I; };
  const good = R2([1, 1]), poor = R2([1, 0.02]), none = R2([1, 0]);
  check('a poor contact (× 50) raises the two-probe resistance', poor > 1.5 * good && poor < 300 * good, `${(good / 1e3).toFixed(2)} kΩ → ${(poor / 1e3).toFixed(1)} kΩ`);
  check('no contact: no current to speak of', Math.abs(none) > 1e8, `${none.toExponential(1)} Ω`);
  const hall = build(load('hall-bar.json')), fabH = analyseFab(load('hall-bar.json'), hall);
  const R4 = (cq) => { const chip = sampleChip(fabH, 'TEST'); chip.contactQ = cq; const S = createChipSession(hall, chip); S.hold(20, 1); let s = 0; const w = S.wire(probesAt(hall, { S: [0, 0.3, 0.5], D: [3, 0.7, 0.5], V1: [1, 0.5, 0.8], V2: [2, 0.5, 0.8] })); for (let k = 0; k < 20; k++) { const r = S.read(w, { mode: 'I', value: 1e-7, compliance: 2 }); s += r.V12 / r.I / 20; } return s; };
  const a4 = R4([1, 1, 1, 1]), b4 = R4([1, 0.01, 1, 1]), c4 = R4([1, 0, 1, 1]);
  check('a poor contact under a voltmeter needle does not change the four-probe reading', near(b4, a4, 0.01), `${a4.toFixed(1)} Ω vs ${b4.toFixed(1)} Ω`);
  check('… but a needle on an electrode with no contact floats: the reading is unrelated to the device', Math.abs(c4 - a4) > 0.5 * Math.abs(a4), `${a4.toFixed(0)} Ω vs ${c4.toFixed(0)} Ω`);
}
console.log(`\n2D FET: ${pass} passed, ${fail} failed — ${fail ? 'FAILURES' : 'ALL CLEAR'}`);
process.exit(fail ? 1 : 0);
