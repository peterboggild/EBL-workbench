// Gate GP3 — how Pro behaves when things go wrong (each a failure seen on 2026-10-06):
//   · a request of a few hundred MB from a worker thread (one big pipe write failed with libuv UNKNOWN);
//   · the core running out of memory (it used to die by std::terminate, and the correction then retried
//     in JavaScript, which needs more): the correction stops with the memory message;
//   · a core killed mid-request: the caller is told; the backend's page core is started again.
// Skips (passes) when the core is not built.   node test/gp3-robust.js
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { check, section, summary } from './lib.js';
import { startCore, coreAvailable, CORE_EXE } from '../desktop/core.mjs';
import { localFracture } from '../src/ui/local.js';
import { packLibrary } from '../src/core/geom/pack.js';
import { demoProject } from '../src/core/project.js';
import { encodeWire, decodeWire } from '../src/core/wire.js';

if (!coreAvailable()) { console.log(`GP3 Pro robustness: SKIPPED — ${CORE_EXE} not built`); process.exit(0); }
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const startServer = (port, env = {}) => {
  const s = spawn(process.execPath, [path.join(here, '..', 'desktop', 'server.mjs'), '--port', String(port), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  s.log = ''; s.stdout.on('data', (d) => { s.log += d; }); s.stderr.on('data', (d) => { s.log += d; });
  return s;
};
const up = async (port) => { for (let k = 0; k < 50; k++) { await sleep(200); try { return await (await fetch(`http://127.0.0.1:${port}/api/ebw/hello`)).json(); } catch { /* not yet */ } } return null; };

try {
  section('A large request from a worker thread');
  {
    const code = `import { parentPort } from 'node:worker_threads';
      const { startCore } = await import(${JSON.stringify(new URL('../desktop/core.mjs', import.meta.url).href)});
      const core = await startCore();
      const data = new Float64Array(30e6); for (let i = 0; i < data.length; i += 1000) data[i] = 1;
      try { const r = await core.request('echo', { n: 2, data }); parentPort.postMessage({ ok: r.sumIn === data.length / 1000 && r.data.length === 2, sum: r.sumIn }); }
      catch (e) { parentPort.postMessage({ ok: false, error: e.message }); }
      core.close();`;
    const r = await new Promise((res) => { const w = new Worker(code, { eval: true, type: 'module' }); w.on('message', res); w.on('error', (e) => res({ ok: false, error: e.message })); });
    check('240 MB from a worker thread arrives whole (sent in pieces)', r.ok, JSON.stringify(r));
  }

  section('The core runs out of memory during a correction');
  {
    const s = startServer(8091, { EBW_CORE_FAIL_OOM: 'srRows' });
    await up(8091);
    const P = demoProject();
    let msg = '';
    try { await localFracture({ project: { library: packLibrary(P.library).packed, psf: P.psf }, opts: { fit: 'contour', desktop: true } }, null, undefined, 'http://127.0.0.1:8091'); msg = 'finished'; }
    catch (e) { msg = e.message; }
    s.kill();
    check('the correction stops with the memory message and what to do', /Not enough free memory/.test(msg) && /region|control-point/.test(msg), msg.slice(0, 160));
    check('it did not retry in JavaScript', !/JavaScript takes it/.test(s.log), s.log.split('\n').filter((l) => /native core/.test(l)).join(' | ').slice(0, 200));
  }

  section('A core killed in the middle of a request');
  {
    const core = await startCore();
    const t = new Float64Array(2e6).fill(1);
    const p = core.request('echo', { n: 1, data: t });
    core.kill();
    let err = '';
    try { await p; } catch (e) { err = e.message; }
    check('the caller is told (no hang)', /native core/.test(err), err);
    const s = startServer(8092);
    const h = await up(8092);
    // kill the backend's page core behind its back, then ask it something
    const before = h && h.core;
    // only this backend's core (its pid from hello), never another Pro window's
    try { process.kill(before.pid); } catch { /* gone */ }
    await sleep(500);
    const ask = async () => decodeWire(await (await fetch('http://127.0.0.1:8092/api/ebw/core', { method: 'POST', body: encodeWire({ type: 'echo', payload: { n: 3 } }) })).arrayBuffer());
    let r = await ask();
    if (!r.ok) r = await ask();            // the first may land on the dead one; the next starts a new core
    s.kill();
    check('the backend starts its page core again and answers', !!before && r.ok && r.result.data.length === 3, JSON.stringify(r).slice(0, 120));
  }
} catch (e) {
  check('the gate ran to the end', false, e.stack);
}
process.exitCode = summary('GP3 Pro robustness') ? 1 : 0;
