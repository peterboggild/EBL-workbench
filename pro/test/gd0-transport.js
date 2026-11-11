// DSW gate D0: the native-core transport (EBL Workbench/DSW-PLUGIN-PLAN.md §2).
// Needs a running DSW host with the ebl-workbench plugin: node test/gd0-transport.js
//   EBW_DSW_URL overrides http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html
// Skips (exit 0, says so) when no host answers, so `node test/run.js` stays usable without DSW.

import { launch } from './cdp.js';
import { check, section, summary } from './lib.js';

const URL_ = process.env.EBW_DSW_URL || 'http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html';
try { const r = await fetch(URL_); if (!r.ok) throw new Error(r.status); }
catch (e) { console.log(`GD0 transport: SKIPPED — no DSW host at ${URL_} (${e.message})`); process.exit(0); }

const page = await launch({ width: 1400, height: 900 });
try {
  await page.goto(URL_ + '?fresh=1');
  await page.eval(`new Promise((r) => { const t = setInterval(() => { if (window.__workbench) { clearInterval(t); r(); } }, 50); })`);
  section('Hello');
  const hello = await page.eval(`(async () => { const n = __workbench.native(); await n.ready; return { backend: __workbench.backend, connected: n.connected, supports: [...n.supports], version: n.version }; })()`);
  check('the DSW build knows it is the DSW build', hello.backend === 'dsw', hello.backend);
  check('the core says hello', hello.connected, JSON.stringify(hello));
  check('it lists what it supports', Array.isArray(hello.supports) && hello.supports.includes('echo'), hello.supports.join(','));

  section('Binary results through the frame channel');
  for (const n of [0, 1, 1000, 1 << 20, 4 << 20]) {
    const r = await page.eval(`(async () => {
      const t0 = performance.now();
      const res = await __workbench.native().request('echo', { n: ${n}, text: 'ø µ ±' });
      const d = res.data; let ok = d.length === ${n};
      for (let i = 0; ok && i < d.length; i += Math.max(1, d.length >> 10)) ok = d[i] === i * 0.5;
      return { len: d.length, ok, n: res.n, text: res.text, ms: Math.round(performance.now() - t0) };
    })()`);
    check(`${n.toLocaleString()} floats arrive intact`, r.ok && r.n === n && r.text === 'ø µ ±', `${r.len} values, ${r.ms} ms`);
  }
  const burst = await page.eval(`(async () => {
    const ns = [10, 200000, 3, 70000, 1];
    const rs = await Promise.all(ns.map((n) => __workbench.native().request('echo', { n })));
    return rs.every((r, k) => r.data.length === ns[k] && r.data[r.data.length - 1] === (ns[k] - 1) * 0.5);
  })()`);
  check('five requests in flight at once each get their own data', burst);

  section('Unsupported requests fail cleanly');
  const un = await page.eval(`__workbench.native().request('nonsense', {}).then(() => 'resolved', (e) => e.message)`);
  check('an unknown type is rejected with a reason', /unsupported/.test(un), un);
} finally { await page.close(); }
process.exitCode = summary('GD0 transport') ? 1 : 0;
