import { startCore } from '../desktop/core.mjs';
import { createTransport } from '../src/core/mc/transport.js';
import { transportPayload } from '../src/core/mc/result.js';
import { encodeWire } from '../src/core/wire.js';
const core = await startCore();
const t = createTransport({ E0: 50, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 });
let t0 = performance.now(); const pay = transportPayload(t); const tPay = performance.now() - t0;
const bytes = encodeWire({ type: 'mcInit', payload: pay }).byteLength;
t0 = performance.now(); await core.request('mcInit', pay); const tInit = performance.now() - t0;
console.log(`payload build ${tPay.toFixed(0)} ms, ${(bytes / 1e6).toFixed(1)} MB wire, mcInit ${tInit.toFixed(0)} ms`);
for (const [count, threads] of [[25, 21], [25, 1], [21, 21]]) { t0 = performance.now(); const r = await core.request('mcBatches', { perBatch: 800, seed: 1, from: 0, count, threads }); console.log(`mcBatches ${count} x 800 e-, threads ${threads}: ${(performance.now() - t0).toFixed(0)} ms (core says ${r.seconds?.toFixed?.(2)} s, n ${r.n})`); }
t0 = performance.now(); let n = 0; for (let b = 0; b < 3; b++) { const r = t.runBatch(800, 1, b); n += 800; } console.log(`JS one thread: 3 batches ${(performance.now() - t0).toFixed(0)} ms`);
core.close();
