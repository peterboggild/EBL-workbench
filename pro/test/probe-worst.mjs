// Which fragments hold a correction's worst error: runs the fractured correction of a GDS the way the
// desktop backend does (worker-thread helpers) and lists the controls furthest from their target, with
// where they are, what the solve gave them (write / base, against the cap and floor) and how many
// design objects of the exposed layers cover the point.
//   node --max-old-space-size=20000 test/probe-worst.mjs "<gds>" [control|contour] [N]
import fs from 'node:fs';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync, PEC_DEFAULTS } from '../src/core/pec/fractured.js';
import { createSrPool } from '../src/workers/srpool.js';
import { demoProject } from '../src/core/project.js';
import { createEngine } from '../src/core/exposure/engine.js';

const lib = readGds(fs.readFileSync(process.argv[2])).library;
const fit = process.argv[3] || 'control', N = +(process.argv[4] || 40);
const HELPER = new URL('../desktop/helper-worker.mjs', import.meta.url);
const pool = createSrPool({ size: 16, spawn: () => { const w = new Worker(HELPER, { resourceLimits: { maxOldGenerationSizeMb: 4096 } }); return { post: (m, t) => w.postMessage(m, t || []), onMessage: (fn) => w.on('message', fn), onError: (fn) => w.on('error', (e) => fn(e.message)), terminate: () => w.terminate() }; } });
const psf = demoProject().psf, t0 = Date.now();
let last = '';
const r = await fractureCorrectAsync({ library: lib, psf }, { fit, packed: true }, (p) => { if (p.stage !== last) { last = p.stage; console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s ${p.stage}`); } }, async (req) => (req.kind === 'solve' ? null : pool.run(req)));
pool.terminate();
const s = r.stats;
console.log(`done ${(s.ms / 1000).toFixed(0)} s: ${s.fragments} fragments, ${s.samples || 0} outline samples, ${s.iterations} iterations, maxErr ${(s.maxErr * 100).toFixed(1)} %, capped ${s.capped}, peak memory ${(process.resourceUsage().maxRSS / 1048576).toFixed(1)} GB (helpers included: they are threads)`);
console.log('held at the dose limit:', JSON.stringify(s.held)); console.log('worst by kind:', JSON.stringify(Object.fromEntries(Object.entries(s.worst).map(([k, v]) => [k, +(v * 100).toFixed(1)]))));
console.log('history (first/last):', s.history.slice(0, 3).map((e) => (e * 100).toFixed(1)).join(' '), '...', s.history.slice(-3).map((e) => (e * 100).toFixed(1)).join(' '));
const o = PEC_DEFAULTS, floor = o.minFactor > 0 ? o.minFactor : 1 / o.maxFactor;
const C = r.controls.map((c) => ({ ...c, e: c.got / c.want - 1 }));
C.sort((a, b) => Math.abs(b.e) - Math.abs(a.e));
const over = (t) => C.filter((c) => Math.abs(c.e) > t).length;
console.log(`controls off by >5 %: ${over(0.05)}, >20 %: ${over(0.2)}, >100 %: ${over(1)} of ${C.length}`);
// design objects covering a point (the exposed design, doses as drawn)
const eng = createEngine({ library: lib, psf });
const design = eng.doseAt(C.slice(0, N).map((c) => [c.x, c.y]), 'shortrange');
const srN = eng.prepare(eng.bbox).split.sr.integral || 1;
for (let k = 0; k < Math.min(N, C.length); k++) {
  const c = C[k], wb = c.write / c.base;
  console.log(`${(c.e * 100).toFixed(1).padStart(8)} %  ${c.kind.padEnd(8)} (${(c.x / 1000).toFixed(3)}, ${(c.y / 1000).toFixed(3)}) um  write/base ${wb.toFixed(3)}${wb <= floor * 1.001 ? ' FLOOR' : wb >= o.maxFactor * 0.999 ? ' CAP' : ''}  want ${c.want.toFixed(1)}  got ${c.got.toFixed(1)}  design SR/norm ${(design[k] / srN / (c.base || 1)).toFixed(2)}`);
}
fs.writeFileSync(`${os.tmpdir()}/worst-${fit}.json`, JSON.stringify({ stats: { ...s, history: s.history }, worst: C.slice(0, 2000) }));
