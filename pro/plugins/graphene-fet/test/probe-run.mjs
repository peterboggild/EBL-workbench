// Quick end-to-end probe: replay a recipe, extract the device, run a gate sweep, print the numbers.
//   node test/probe-run.mjs <recipe.json> [seed]
import fs from 'node:fs';
import { createFabEngine } from '../src/core/ebw.js';
import { extractDevice } from '../src/core/device.js';
import { analyseFab, sampleChip, G0_4 } from '../src/core/fabmodel.js';
import { createChipSession, sweepSchedule } from '../src/core/measure.js';
import { squaresBetween } from '../src/core/fem.js';

const rec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const seed = process.argv[3] || 'TEST';
let t = performance.now();
const eng = createFabEngine();
const flow = eng.replay(rec.substrate, rec.steps);
const dev = extractDevice(eng, flow);
console.log(`replay+extract ${(performance.now() - t).toFixed(0)} ms, grid ${dev.W}×${dev.D}, h ${dev.h} nm`);
for (const c of dev.checks) console.log(`  [${c.level}] ${c.title}: ${c.text}`);
const fab = analyseFab(rec, dev);
const chip = sampleChip(fab, seed);
console.log('fab', fab.sub, 'coats', fab.nCoats, 'clean', fab.cleanContacts, JSON.stringify(fab.central));
console.log(`chip μC ${chip.muCm2.toFixed(0)} μeff(1e12) ${chip.muEffRef.toFixed(0)} cm²/Vs, n_imp ${(chip.nImp / 1e16).toFixed(2)}e12, n0 ${(chip.n0 / 1e16).toFixed(3)}e12, α ${chip.alpha.toFixed(3)}, ρc ${(chip.rhoC * 1e12).toFixed(0)} Ω·µm²`);
const E = dev.electrodes;
t = performance.now();
const nsq = squaresBetween(dev, 0, E.length - 1);
console.log(`squares E1→E2 ${nsq.toFixed(3)} (${(performance.now() - t).toFixed(0)} ms)`);
t = performance.now();
const S = createChipSession(dev, chip);
if (process.env.STEPTOL) S.fem.opts = { stepTol: +process.env.STEPTOL, coarse: process.env.COARSE !== '0' };
console.log(`fem build ${(performance.now() - t).toFixed(0)} ms, unknowns ${S.fem.n} (graphene ${S.fem.nG})`);
const at = (e, fx, fz) => { const [x0, z0, x1, z1] = E[e].bb; return { x: (x0 + fx * (x1 - x0 + 1)) * dev.h, z: (z0 + fz * (z1 - z0 + 1)) * dev.h, e }; };
const L = E.length - 1;
const probes = E.length >= 4 ? { S: at(0, 0.3, 0.5), D: at(L, 0.7, 0.5), V1: at(1, 0.5, 0.8), V2: at(2, 0.5, 0.8) } : { S: at(0, 0.3, 0.5), D: at(1, 0.7, 0.5), V1: at(0, 0.5, 0.1), V2: at(1, 0.5, 0.9) };
const wiring = S.wire(probes);
const sw = { start: -40, stop: 40, step: +(process.env.STEP || 0.5), dwell: 0.2, sweeps: 2, loop: true };
const pts = sweepSchedule(sw);
S.hold(sw.start, 5);
t = performance.now();
let iters = 0; const rec2 = [];
for (const p of pts) { S.hold(p.Vg, sw.dwell); const r = S.read(wiring, { mode: 'V', value: 0.01, compliance: 1e-3 }); iters += r.iters; rec2.push({ ...p, ...r, R: r.Vsd / r.I, R4: r.V12 / r.I }); }
const ms = performance.now() - t;
console.log(`${pts.length} points in ${ms.toFixed(0)} ms (${(ms / pts.length).toFixed(1)} ms/pt, ${(iters / pts.length).toFixed(1)} iters/pt)`);
for (const s of [1, 2]) for (const d of [1, -1]) {
  const leg = rec2.filter((r) => r.sweep === s && r.dir === d);
  const mx = leg.reduce((a, b) => (b.R > a.R ? b : a));
  console.log(`sweep ${s} ${d > 0 ? 'fwd' : 'bwd'}: R max ${(mx.R / 1e3).toFixed(2)} kΩ at Vg ${mx.Vg.toFixed(1)} V (VD model ${mx.VD.toFixed(2)}), G_min ${(1 / mx.R / G0_4).toFixed(2)}·4e²/h; R(-40) ${(leg.find((r) => r.Vg === -40)?.R / 1e3).toFixed(2)} kΩ R(+40) ${(leg.find((r) => r.Vg === 40)?.R / 1e3).toFixed(2)} kΩ; R4/R2 ${(mx.R4 / mx.R).toFixed(3)}`);
}
if (process.env.DUMP) for (const d of [1, -1]) console.log(d, rec2.filter((r) => r.sweep === 2 && r.dir === d && r.Vg > 2 && r.Vg < 11).map((r) => `${r.Vg}:${(r.R / 1e3).toFixed(2)}/${r.VD.toFixed(1)}/${(r.nCh/1e16).toFixed(2)}`).join(' '));
