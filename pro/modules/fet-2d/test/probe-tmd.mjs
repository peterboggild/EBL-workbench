// A MoS₂ (or any) recipe end to end, with the transistor numbers: threshold, mobility, subthreshold
// swing, on/off, contacts, solver effort.   node test/probe-tmd.mjs <recipe.json> [seed] [range]
import fs from 'node:fs';
import { createFabEngine } from '../src/core/ebw.js';
import { extractDevice } from '../src/core/device.js';
import { analyseFab, sampleChip, E } from '../src/core/fabmodel.js';
import { createChipSession, sweepSchedule } from '../src/core/measure.js';
import { squaresBetween } from '../src/core/fem.js';
import { KT_EV } from '../src/core/transport.js';

const rec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), seed = process.argv[3] || 'TEST', V = +(process.argv[4] || 30);
const eng = createFabEngine(), flow = eng.replay(rec.substrate, rec.steps), dev = extractDevice(eng, flow, rec);
const fab = analyseFab(rec, dev), chip = sampleChip(fab, seed);
console.log(`kind ${dev.kind}, sub ${fab.sub}, layers ${dev.chLayers}, C ${(dev.capMedian * 1e5).toFixed(2)} nF/cm²`);
if (chip.kind === 'tmd') console.log(`chip: μ ${chip.muCm2.toFixed(1)} (imp ${chip.muParts.imp.toFixed(0)}, ph ${chip.muParts.ph.toFixed(0)}, spp ${chip.muParts.spp.toFixed(0)}, sr ${chip.muParts.sr.toFixed(0)}), n_D ${(chip.nD / 1e16).toFixed(2)}e12, D_it ${(chip.dit / 1e16).toFixed(2)}e12 → SS ${(Math.LN10 * KT_EV * (1 + (E * chip.dit) / dev.capMedian) * 1000).toFixed(0)} mV/dec, α ${chip.alpha.toFixed(3)}, ρc ${(chip.rhoC * 1e12).toFixed(0)} Ω·µm²`);
else console.log(`chip: μ(1e12) ${chip.muEffRef.toFixed(0)}, μC ${chip.muCm2.toFixed(0)}, n_imp ${(chip.nImp / 1e16).toFixed(2)}e12, lc ${(chip.lc * 1e9).toFixed(0)} nm, ρ_size ${chip.rhoSizeRef.toFixed(0)} Ω, ρ_edge ${(chip.rhoEdge * 1e6).toFixed(0)} Ω·µm`);
const El = dev.electrodes, L = El.length - 1, nsq = squaresBetween(dev, 0, L);
const S = createChipSession(dev, chip);
const at = (e, fx, fz) => { const [x0, z0, x1, z1] = El[e].bb; return { x: (x0 + fx * (x1 - x0 + 1)) * dev.h, z: (z0 + fz * (z1 - z0 + 1)) * dev.h, e }; };
const probes = El.length >= 4 ? { S: at(0, 0.3, 0.5), D: at(L, 0.7, 0.5), V1: at(1, 0.5, 0.8), V2: at(2, 0.5, 0.8) } : { S: at(0, 0.3, 0.5), D: at(1, 0.7, 0.5) };
const wiring = S.wire(probes), bias = { mode: 'V', value: 0.1, compliance: 1e-4 };
const sw = { start: -V, stop: V, step: 0.5, dwell: 0.2, sweeps: 1, loop: true }, pts = sweepSchedule(sw);
S.hold(sw.start, 5);
let iters = 0, maxIt = 0; const t0 = performance.now(), out = [];
for (const p of pts) { S.hold(p.Vg, sw.dwell); const r = S.read(wiring, bias); iters += r.iters; maxIt = Math.max(maxIt, r.iters); out.push({ ...p, ...r, G: r.I / r.Vsd }); }
console.log(`${pts.length} points, ${((performance.now() - t0) / pts.length).toFixed(1)} ms/pt, ${(iters / pts.length).toFixed(1)} CG iterations/pt (max ${maxIt}); L/W ${nsq.toFixed(2)}`);
for (const d of [1, -1]) {
  const leg = out.filter((r) => r.dir === d);
  let best = null;
  for (let i = 2; i < leg.length - 2; i++) { const gm = (leg[i + 2].G - leg[i - 2].G) / (leg[i + 2].Vg - leg[i - 2].Vg); if (gm > 0 && (!best || gm > best.gm)) best = { gm, vth: leg[i].Vg - leg[i].G / gm, at: leg[i].Vg }; }
  const I = (r) => Math.abs(r.I), Imax = Math.max(...leg.map(I)), Imin = Math.min(...leg.map(I));
  let ss = Infinity;
  for (let i = 0; i + 2 < leg.length; i++) { const a = I(leg[i]), b = I(leg[i + 2]); if (Math.min(a, b) < 3e-11 || Math.max(a, b) > 0.01 * Imax) continue; const dl = Math.abs(Math.log10(b / a)); if (dl > 0.05) ss = Math.min(ss, Math.abs(leg[i + 2].Vg - leg[i].Vg) / dl); }
  console.log(`${d > 0 ? 'up  ' : 'down'}: V_th ${best ? best.vth.toFixed(2) : '—'} V (model ${leg[leg.length >> 1].VD.toFixed(2)}), μ_FE(2p) ${best ? ((nsq * best.gm) / dev.capMedian * 1e4).toFixed(1) : '—'} cm²/Vs, SS ${(ss * 1000).toFixed(0)} mV/dec, I_on ${Imax.toExponential(2)} A, I_off ${Imin.toExponential(1)} A, on/off 10^${Math.log10(Imax / Math.max(Imin, 5e-12)).toFixed(1)}`);
  const hi = leg.reduce((a, b) => (b.Vg > a.Vg ? b : a));
  console.log(`      at ${hi.Vg} V: R2p ${(1 / hi.G / 1e3).toFixed(1)} kΩ, channel sheet ${(1 / (E * hi.nCh * chip.mu) / 1e3).toFixed(1)} kΩ/□ × ${nsq.toFixed(2)} = ${(nsq / (E * hi.nCh * chip.mu) / 1e3).toFixed(1)} kΩ${Number.isFinite(hi.V12) ? `, R4p ${(hi.V12 / hi.I / 1e3).toFixed(2)} kΩ` : ''}`);
}
