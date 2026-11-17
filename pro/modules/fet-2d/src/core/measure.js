// The measurement: a source-measure unit between S and D, a voltmeter between V1 and V2, and a
// gate supply on the substrate. A run sweeps the gate through a schedule of points; at each point the
// gate is held for the dwell time (the traps relax meanwhile, in simulated time), then the sheet is
// solved by the FEM and the instruments read, with noise.
//
// The chip carries its history: trap charge left by one run is still there at the start of the next.

import { buildFem } from './fem.js';
import { sheetState, advanceTraps, newTraps, trapDensity, inhomogeneityField, diracVoltage } from './transport.js';
import { mulberry32 } from './rng.js';

export const PROBES = ['S', 'D', 'V1', 'V2'];
export const TIP_NM = 30;   // probe tip radius on the pad

// Gate dielectric breakdown. Every layer carries the field D/(ε₀εᵢ) with D = C·V_g; when the weakest
// passes its breakdown strength (this chip's: the nominal × a spread), a conducting path forms through
// the stack at one spot under the graphene:
//   soft breakdown  a leak of ~10 nS from the gate into the graphene: a gate current flows, the curves
//                   are distorted, and the path grows while the field stays high (progressive breakdown)
//   hard breakdown  a short (~1 mS): the gate supply runs into its compliance, the gate no longer acts,
//                   and the chip is ruined
// Either way the data are no longer those of the device: the sample has to be rebuilt.
export const GATE_COMPLIANCE = 1e-5;   // A, the gate supply's current limit (10 µA)
const G_SOFT = 1e-8, G_HARD = 1e-3, G_HARD_FROM = 3e-6;

export function createChipSession(dev, chip) {
  const fem = buildFem(dev, chip);
  const field = inhomogeneityField(dev, chip);
  const noise = mulberry32(chip.noiseSeed);
  const gauss = () => { let a, b, r; do { a = 2 * noise() - 1; b = 2 * noise() - 1; r = a * a + b * b; } while (r >= 1 || r === 0); return a * Math.sqrt((-2 * Math.log(r)) / r); };
  const bdRand = mulberry32((chip.noiseSeed ^ 0x5bd1e995) >>> 0);
  const S = {
    dev, chip, fem, field,
    traps: newTraps(), t: 0, Vg: 0,
    // breakdown: state 'intact' | 'soft' | 'hard'; g: the leak conductance (S); node: where it enters the graphene
    bd: { state: 'intact', g: 0, node: -1, cell: -1, at: null, t: null },
    get broken() { return S.bd.state === 'hard'; },
    sheet: { n: new Float32Array(dev.N), sig: new Float32Array(dev.N) },
    last: null,     // the last solved state, for the maps
    drift: 0,
    vbd: dev.vbdNom * chip.ebdScale,   // this chip's breakdown voltage
  };

  // the field in each gate layer at Vg (V/m), its breakdown strength on this chip, and the worst ratio
  S.fieldAt = (Vg) => {
    const L = dev.stackLayers.filter((l) => !l.gate);
    const out = L.map((l) => ({ name: l.name, tNm: l.tNm, E: (dev.capMedian * Math.abs(Vg)) / (8.8541878128e-12 * l.eps), Ebd: l.ebd * chip.ebdScale }));
    const worst = out.reduce((a, l) => (!a || l.E / l.Ebd > a.E / a.Ebd ? l : a), null);
    return { layers: out, worst };
  };

  function breakDown(Vg) {
    // where: a random spot under the graphene, away from the contacts
    const cells = []; for (let c = 0; c < dev.N; c++) if (dev.gr[c] && !dev.topContact[c]) cells.push(c);
    const c = cells[Math.floor(bdRand() * cells.length)] ?? 0, W = dev.W, x = c % W, z = (c / W) | 0;
    S.bd.cell = c; S.bd.node = fem.gNode[z * fem.NX + x];
    // a third of the events are hard straight away, the rest start soft
    S.bd.state = bdRand() < 0.35 ? 'hard' : 'soft';
    S.bd.g = S.bd.state === 'hard' ? G_HARD : G_SOFT * Math.exp(0.7 * (bdRand() - 0.5));
    S.bd.at = Vg; S.bd.t = S.t;
  }

  // the probes' Dirichlet / readout nodes
  S.wire = (probes) => {
    const out = {};
    for (const k of PROBES) {
      const p = probes[k];
      if (!p) { out[k] = null; continue; }
      const nodes = fem.probeNodes(p.x, p.z, TIP_NM);
      out[k] = nodes.length ? { nodes, e: p.e } : null;
    }
    return out;
  };

  // let simulated time pass at a gate voltage
  S.hold = (Vg, dt) => {
    if (S.bd.state === 'hard') { S.t += dt; return; }
    const nSub = Math.max(1, Math.ceil(dt / (chip.tauFast / 4)));
    for (let k = 0; k < nSub; k++) {
      const h = dt / nSub;
      if (S.bd.state === 'intact' && Math.abs(Vg) > S.vbd) breakDown(Vg);
      // a soft path grows while the field stays near the breakdown field, and turns hard
      if (S.bd.state === 'soft' && Math.abs(Vg) > 0.85 * S.vbd) {
        S.bd.g *= Math.exp((h * 0.5 * (Math.abs(Vg) / S.vbd - 0.85)) / 0.15);   // ≈ 0.5 e-folds per second at the breakdown field
        if (S.bd.g > G_HARD_FROM || S.bd.g * Math.abs(Vg) > GATE_COMPLIANCE) { S.bd.state = 'hard'; S.bd.g = G_HARD; S.bd.t = S.t; }
      }
      if (S.bd.state === 'hard') break;
      advanceTraps(S.traps, chip, dev.capMedian, Vg, h);
    }
    S.t += dt; S.Vg = Vg;
  };

  // warm-start history of the drive solution (S at 1 V, D at 0 V), extrapolated along a sweep
  function solveDrive(wiring, fixed) {
    const key = wiring.S.nodes[0] + ':' + wiring.D.nodes[0];
    const H = S.hist && S.hist.key === key ? S.hist : (S.hist = { key, xs: [], vg: [] });
    if (H.xs.length === 2 && H.vg[1] !== H.vg[0]) {
      const t = (S.Vg - H.vg[1]) / (H.vg[1] - H.vg[0]);
      if (Math.abs(t) <= 2) { const a = H.xs[0], b = H.xs[1], x = fem.x; for (let i = 0; i < x.length; i++) x[i] = b[i] + t * (b[i] - a[i]); }
    } else if (H.xs.length) fem.x.set(H.xs[H.xs.length - 1]);
    const r = fem.solve(fixed);
    if (H.xs.length === 2) { const old = H.xs.shift(); old.set(fem.x); H.xs.push(old); H.vg.shift(); }
    else H.xs.push(new Float64Array(fem.x));
    H.vg.push(S.Vg);
    return r;
  }

  // solve the sheet at the present gate and trap state. Superposition of two solutions:
  //   A: S at 1 V, D at 0 V, no leak source (the drive)
  //   B: S and D at 0 V, the leak current g·V_g fed in where the dielectric broke (only after breakdown)
  // The potential for a source voltage V_S is V_S·A + B.
  S.solveAt = (wiring) => {
    const nT = trapDensity(S.traps);
    const st = sheetState(dev, chip, field, S.Vg, nT, S.sheet);
    fem.setSheet(st.sig, st.contactScale);
    const leak = S.bd.state === 'soft' && S.bd.node >= 0;
    if (leak) fem.addDiag(S.bd.node, S.bd.g);
    const fixedA = [], fixedB = [];
    for (const i of wiring.S.nodes) { fixedA.push([i, 1]); fixedB.push([i, 0]); }
    for (const i of wiring.D.nodes) { fixedA.push([i, 0]); fixedB.push([i, 0]); }
    const r = solveDrive(wiring, fixedA);
    // the current: the mean of what leaves S and what arrives at D (their difference is the solver's residual)
    const IA = 0.5 * (fem.reaction(wiring.S.nodes) - fem.reaction(wiring.D.nodes));   // A at 1 V
    const pick = (nodes) => fem.mean(nodes);
    const A = { vS: pick(wiring.S.nodes), vD: pick(wiring.D.nodes), v1: wiring.V1 ? pick(wiring.V1.nodes) : NaN, v2: wiring.V2 ? pick(wiring.V2.nodes) : NaN, leak: leak ? fem.x[S.bd.node] : 0 };
    let B = null, iters = r.iters;
    if (leak) {
      const xA = new Float64Array(fem.x);
      if (S.xB) fem.x.set(S.xB); else fem.x.fill(0);
      const rb = fem.solve(fixedB, { src: [[S.bd.node, S.bd.g * S.Vg]] });
      iters += rb.iters;
      B = { IS: fem.reaction(wiring.S.nodes), v1: wiring.V1 ? pick(wiring.V1.nodes) : NaN, v2: wiring.V2 ? pick(wiring.V2.nodes) : NaN, leak: fem.x[S.bd.node], x: new Float64Array(fem.x) };
      S.xB = B.x;
      fem.x.set(xA);              // the maps show the drive solution
    }
    S.last = { Vg: S.Vg, nT, st, I1: IA, v1: A.v1, v2: A.v2, vS: A.vS, vD: A.vD, A, B, iters, x: fem.x };
    return S.last;
  };

  // one reading with the instruments. bias: {mode: 'I' | 'V', value, compliance}
  S.read = (wiring, bias) => {
    if (S.bd.state === 'hard') return { broken: true, state: 'hard', IG: GATE_COMPLIANCE * Math.sign(S.Vg || 1) };
    const L = S.solveAt(wiring), IA = L.I1, IB = L.B ? L.B.IS : 0;
    // the SMU's current at S is V_S·I_A + I_B (I_B: the part of the leak current that leaves through S)
    let I, V;
    if (bias.mode === 'I') { I = bias.value; V = (I - IB) / IA; if (Math.abs(V) > bias.compliance) { V = Math.sign(V) * bias.compliance; I = V * IA + IB; } }
    else { V = bias.value; I = V * IA + IB; if (Math.abs(I) > bias.compliance) { I = Math.sign(I) * bias.compliance; V = (I - IB) / IA; } }
    const inCompliance = bias.mode === 'I' ? Math.abs(I - bias.value) > Math.abs(bias.value) * 1e-3 : Math.abs(I) >= bias.compliance * 0.999;
    // the gate current: through the broken spot
    const IG = L.B ? S.bd.g * (S.Vg - (V * L.A.leak + L.B.leak)) : 0;
    // noise: a relative part and an instrument floor; a slow drift of the contacts
    S.drift = 0.995 * S.drift + 0.1 * chip.noiseRel * gauss();
    const rel = () => 1 + chip.noiseRel * gauss() + S.drift * 0.2;
    const In = I * rel() + 2e-12 * gauss(), Vn = V * rel() + 0.5e-6 * gauss();
    const v12 = Number.isFinite(L.v1) && Number.isFinite(L.v2) ? V * (L.v1 - L.v2) + (L.B ? L.B.v1 - L.B.v2 : 0) : NaN;
    let V12 = Number.isFinite(v12) ? v12 * rel() + 0.5e-6 * gauss() : NaN;
    // a voltmeter needle on an electrode with no contact to the channel floats: it reads a wandering
    // pick-up voltage that has nothing to do with the device (a poor contact is fine for a voltmeter)
    const open = (w) => w && chip.contactQ && chip.contactQ[w.e] === 0;
    if (Number.isFinite(V12) && (open(wiring.V1) || open(wiring.V2))) { S.vFloat = 0.97 * (S.vFloat || 0) + 3e-4 * gauss(); V12 = S.vFloat; }
    return { I: In, Vsd: Vn, V12, IG: IG + 5e-13 * gauss(), state: S.bd.state, inCompliance, nCh: L.st.nCh, EFch: L.st.EFch, nT: L.nT, gLeak: L.B ? S.bd.g : 0, VD: diracVoltage(dev, chip, L.nT), iters: L.iters };
  };

  // The maps of an earlier reading, solved again: the sheet at that gate voltage and trap charge (and
  // leak, if the dielectric was leaking then), with that run's wiring. A side calculation: the chip's
  // state, the live solution and the sweep's warm start are left as they were. Returns the drive
  // solution (S at 1 V, D at 0 V) as the maps use it: {fem: {x, NX, gNode, mNode, n}, sheet: {n, sig}, iters}.
  S.mapAt = (Vg, nT, gLeak, wiring) => {
    if (!wiring?.S || !wiring?.D || !Number.isFinite(Vg) || !Number.isFinite(nT)) return null;
    const sheet = { n: new Float32Array(dev.N), sig: new Float32Array(dev.N) };
    const st = sheetState(dev, chip, field, Vg, nT, sheet);
    const keep = new Float64Array(fem.x);
    fem.setSheet(st.sig, st.contactScale);
    if (gLeak > 0 && S.bd.node >= 0) fem.addDiag(S.bd.node, gLeak);
    const fixed = [];
    for (const i of wiring.S.nodes) fixed.push([i, 1]);
    for (const i of wiring.D.nodes) fixed.push([i, 0]);
    const r = fem.solve(fixed);
    const x = new Float64Array(fem.x);
    fem.x.set(keep);
    return { fem: { x, NX: fem.NX, gNode: fem.gNode, mNode: fem.mNode, n: fem.n }, sheet, iters: r.iters };
  };
  return S;
}

// the gate points of a run: each sweep goes start → stop and, as a loop, back to start
export function sweepSchedule(sw) {
  const start = +sw.start, stop = +sw.stop, step = Math.abs(+sw.step) || 1, sweeps = Math.max(1, Math.round(+sw.sweeps || 1));
  const dir = stop >= start ? 1 : -1, nSteps = Math.max(1, Math.round(Math.abs(stop - start) / step));
  const leg = (a, b) => { const out = []; for (let k = 0; k <= nSteps; k++) out.push(a + ((b - a) * k) / nSteps); return out; };
  const pts = [];
  for (let s = 0; s < sweeps; s++) {
    for (const v of leg(start, stop)) pts.push({ Vg: v, sweep: s + 1, dir });
    if (sw.loop !== false) for (const v of leg(stop, start).slice(1)) pts.push({ Vg: v, sweep: s + 1, dir: -dir });
  }
  return pts;
}

export function scheduleSummary(sw) {
  const pts = sweepSchedule(sw), dwell = Math.max(0.01, +sw.dwell || 0.1);
  const step = Math.abs(+sw.step) || 1;
  return { points: pts.length, seconds: pts.length * dwell + (+sw.preHold || 0), rate: step / dwell };
}
