// ChipV11 contour fit with the core, no JavaScript fallback: request sizes and what goes wrong
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { readGds } from '../src/core/gds/read.js';
import { findExactDuplicates } from '../src/core/gds/dedupe.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { createSrPool } from '../src/workers/srpool.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { encodeWire } from '../src/core/wire.js';
import { startCore } from '../desktop/core.mjs';
const lib = readGds(fs.readFileSync('../ChipV11 2.gds')).library; findExactDuplicates(lib).remove();
const HELPER = new URL('../desktop/helper-worker.mjs', import.meta.url);
const pool = createSrPool({ size: 16, spawn: () => { const w = new Worker(HELPER, { resourceLimits: { maxOldGenerationSizeMb: 4096 } }); return { post: (m, t) => w.postMessage(m, t || []), onMessage: (fn) => w.on('message', fn), onError: (fn) => w.on('error', (e) => fn(e.message)), terminate: () => w.terminate() }; } });
const core = await startCore({ log: (s) => console.log('   ' + s) });
const f64 = (a) => (a instanceof Float64Array ? a : Float64Array.from(a)), i32 = (a) => (a instanceof Int32Array ? a : Int32Array.from(a));
const typed = (p) => ({ ...p, pts: f64(p.pts), polys: { off: i32(p.polys.off), xy: f64(p.polys.xy), dose: f64(p.polys.dose), key: i32(p.polys.key) } });
const t0 = Date.now(); const mem = () => `node ${(process.memoryUsage().rss / 2 ** 30).toFixed(1)} GB`;
try {
  const r = await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, { fit: 'contour', packed: true }, (p) => {}, async (req) => {
    if (req.kind === 'fracture') return pool.run(req);
    if (req.kind === 'solve') {
      const body = encodeWire({ type: 'pecSolve', payload: { token: req.sr.token, prob: req.prob, pts: req.pts.xy, lr: req.lr } }).byteLength;
      console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s solve request ${(body / 2 ** 20).toFixed(0)} MB, ${mem()}`);
      const res = await core.request('pecSolve', { token: req.sr.token, prob: req.prob, pts: req.pts.xy, lr: req.lr });
      console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s solve done: it ${res.it}, err ${(100 * res.err).toFixed(2)} %`);
      return res;
    }
    const payload = createEngine({ library: req.library, psf: req.psf }).srPayload(req.pts, req.kind, (sh) => sh.fi, req.roi);
    const p = typed(payload); if (req.kind === 'sr') p.keep = true;
    const body = encodeWire({ type: 'srRows', payload: p }).byteLength;
    console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s ${req.kind}: ${req.pts.length.toLocaleString()} points, ${p.polys.dose.length.toLocaleString()} polygons, request ${(body / 2 ** 20).toFixed(0)} MB, ${mem()}`);
    const res = await core.request('srRows', p);
    console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s ${req.kind} done ${res.kept != null ? `(kept, ${res.entries.toLocaleString()} entries)` : ''}, ${mem()}`);
    return req.kind === 'sr' ? { token: res.kept, entries: res.entries } : res.values;
  });
  console.log(`DONE ${((Date.now() - t0) / 1000).toFixed(0)} s: ${r.stats.fragments} fragments, ${r.stats.samples} samples, it ${r.stats.iterations}, maxErr ${(100 * r.stats.maxErr).toFixed(2)} %, outline rms ${(100 * r.stats.outlineRms).toFixed(2)} %`);
} catch (e) { console.log('FAILED: ' + e.message); }
finally { pool.terminate(); core?.close(); }
