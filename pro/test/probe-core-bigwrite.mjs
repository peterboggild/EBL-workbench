// a large request from a worker thread (as the Pro correction sends them): 600 MB echo
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
if (isMainThread) {
  const w = new Worker(new URL(import.meta.url));
  w.on('message', (m) => { console.log(m); }); w.on('error', (e) => console.log('worker error', e.message));
} else {
  const { startCore } = await import('../desktop/core.mjs');
  const core = await startCore({ log: (s) => parentPort.postMessage(s) });
  const data = new Float64Array(75e6); for (let i = 0; i < data.length; i += 1000) data[i] = 1;
  const t0 = Date.now();
  try { const r = await core.request('echo', { n: 3, data }); parentPort.postMessage(`600 MB from a worker thread: ok, sum ${r.sumIn} (want ${data.length / 1000}), ${Date.now() - t0} ms`); }
  catch (e) { parentPort.postMessage('FAILED: ' + e.message); }
  core.close();
}
