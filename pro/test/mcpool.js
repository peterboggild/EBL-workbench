// Parallel Monte Carlo in Node for the gates: worker_threads run batches of the same core code
// the browser's Web Workers run.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch } from '../src/core/mc/result.js';

if (!isMainThread) {
  const t = createTransport(workerData.cfg);
  parentPort.on('message', (m) => {
    if (m.stop) { process.exit(0); }
    const b = t.runBatch(m.n, m.seed, m.batch);
    parentPort.postMessage(b, [b.tally.buffer, b.depLayer.buffer]);
  });
}

// Runs `batches` batches of `perBatch` electrons over up to `threads` workers.
export async function runParallel(cfg, { batches = 40, perBatch = 500, seed = 1, threads = Math.max(1, cpus().length - 2) } = {}) {
  const t = createTransport(cfg);
  const acc = makeAccumulator(t);
  const nW = Math.min(threads, batches);
  const file = fileURLToPath(import.meta.url);
  const workers = Array.from({ length: nW }, () => new Worker(file, { workerData: { cfg } }));
  let next = 0;
  const t0 = performance.now();
  await Promise.all(workers.map((w) => new Promise((resolve, reject) => {
    const feed = () => {
      if (next >= batches) { w.postMessage({ stop: true }); resolve(); return; }
      w.postMessage({ n: perBatch, seed, batch: next++ });
    };
    w.on('message', (b) => { addBatch(acc, b); feed(); });
    w.on('error', reject);
    feed();
  })));
  acc.ms = performance.now() - t0;
  return { acc, transport: t };
}
