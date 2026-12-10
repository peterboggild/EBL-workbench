// Monte Carlo worker: builds the transport once per run and runs batches on request.
//   in:  {type:'init', cfg, engine}  then  {type:'batch', n, seed, batch}
//        {type:'trace', nShow, nDep, seed, view}   tracks + deposition map for the trajectory view
//   out: {type:'ready', engine, note}  and {type:'batch', b} (JavaScript) / {type:'agg', a} (WebAssembly) /
//        {type:'trace', r} (typed arrays transferred)
// engine: 'wasm' (default) runs the batches in the native core's C++ compiled to WebAssembly (2026-12-10,
// PLAN-ELECTRON-WASM.md W2) — the same batches, seeded by (seed, index), merged like result.js addAggregate;
// 'js' (or a browser without WebAssembly, or a module that fails to start) runs them in JavaScript as before.
// The trajectory view always uses the JavaScript transport.

import { createTransport } from '../core/mc/transport.js';
import { transportPayload } from '../core/mc/result.js';
import { traceRun } from '../core/mc/trace.js';
import createEbwMc from './wasm/ebw-mc.cjs';

let t = null, W = null;
async function startWasm(tr) {
  const M = await createEbwMc();
  const p = M.stringToNewUTF8(JSON.stringify(transportPayload(tr)));
  const rc = M._ebw_mc_init(p);
  M._free(p);
  if (rc) throw new Error(M.UTF8ToString(M._ebw_mc_error()));
  return (n, seed, b) => {
    const r = M._ebw_mc_batches(n, seed, b, 1);
    if (!r) throw new Error(M.UTF8ToString(M._ebw_mc_error()));
    return JSON.parse(M.UTF8ToString(r));
  };
}
self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      t = createTransport(m.cfg); W = null;
      let note = null;
      if (m.engine !== 'js' && typeof WebAssembly === 'object') { try { W = await startWasm(t); } catch (e) { note = `WebAssembly Monte Carlo did not start (${e.message || e}); JavaScript used`; } }
      self.postMessage({ type: 'ready', engine: W ? 'wasm' : 'js', note });
      return;
    }
    if (m.type === 'batch') {
      if (W) { self.postMessage({ type: 'agg', a: W(m.n, m.seed, m.batch) }); return; }
      const b = t.runBatch(m.n, m.seed, m.batch);
      self.postMessage({ type: 'batch', b }, [b.tally.buffer, b.depLayer.buffer]);
    }
    if (m.type === 'trace') {
      const r = traceRun(t, m);
      const tr = [r.xy.buffer, r.off.buffer, r.flags.buffer, r.elec.buffer];
      if (r.grid) tr.push(r.grid.buffer);
      self.postMessage({ type: 'trace', id: m.id, r }, tr);
    }
  } catch (e) { self.postMessage({ type: 'error', id: m.id, error: e.message || String(e) }); }
};
