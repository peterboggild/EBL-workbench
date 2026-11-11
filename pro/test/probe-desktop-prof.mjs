// Where the desktop backend's correction thread spends its time in one stage: runs the correction as
// pec-worker.mjs does (worker-thread helpers), here on the main thread, and takes a CPU profile of the
// first PROF_S seconds of the stage named STAGE (default 'sr').
//   node --max-old-space-size=20000 test/probe-desktop-prof.mjs "<gds>" [control|contour]
import fs from 'node:fs';
import os from 'node:os';
import inspector from 'node:inspector/promises';
import { Worker } from 'node:worker_threads';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { createSrPool } from '../src/workers/srpool.js';
import { demoProject } from '../src/core/project.js';

const lib = readGds(fs.readFileSync(process.argv[2])).library;
const fit = process.argv[3] || 'control', STAGE = process.env.STAGE || 'sr', PROF_S = +(process.env.PROF_S || 40);
const HELPER = new URL('../desktop/helper-worker.mjs', import.meta.url);
const pool = createSrPool({ size: 16, spawn: () => { const w = new Worker(HELPER, { resourceLimits: { maxOldGenerationSizeMb: 4096 } }); return { post: (m, t) => w.postMessage(m, t || []), onMessage: (fn) => w.on('message', fn), onError: (fn) => w.on('error', (e) => fn(e.message)), terminate: () => w.terminate() }; } });
const session = new inspector.Session(); session.connect();
await session.post('Profiler.enable');
let profiling = false, stopped = false;
const t0 = Date.now();
globalThis.__EBW_DBG = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s  ' + m);
const stop = async () => {
  if (stopped) return; stopped = true;
  const { profile } = await session.post('Profiler.stop');
  fs.writeFileSync(`${os.tmpdir()}/desktop-${STAGE}.cpuprofile`, JSON.stringify(profile));
  const self = new Map(), total = profile.endTime - profile.startTime, dt = total / profile.samples.length;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const s of profile.samples) { const n = byId.get(s), k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + dt); }
  console.log(`profile of ${(total / 1e6).toFixed(1)} s of stage ${STAGE}:`);
  for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${(v / 1e6).toFixed(2).padStart(7)} s  ${k}`);
  pool.terminate(); process.exit(0);
};
await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, { fit, packed: true }, async (p) => {
  if (!profiling && p.stage === STAGE) {
    profiling = true; console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: stage ${STAGE}, profiling ${PROF_S} s`);
    await session.post('Profiler.start'); setTimeout(stop, PROF_S * 1000);
  }
}, async (req) => (req.kind === 'solve' ? null : pool.run(req)));
await stop();
