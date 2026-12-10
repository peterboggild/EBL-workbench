// Gate GW2 (2026-12-10) — the Monte Carlo of the native core compiled to WebAssembly, run in every Monte Carlo worker of
// the browser (PLAN-ELECTRON-WASM.md, stage W2): the same physics as the JavaScript Monte Carlo (same settings, same
// seed, same batches; the two differ only through floating point, so they agree within the statistics, not bit for
// bit), faster, and working in WebKit (iPhone, iPad).
//   node test/gw2-wasm-mc.mjs
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { check, section, summary, pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';

// 100 kV on 250 nm CSAR / 600 nm SiO₂ / Si (the SQUID stack), a fixed number of electrons (no early stop)
const N = 40000;
const setup = (engine) => `(() => {
  const set = (id, v) => { const e = document.getElementById(id); e.value = String(v); e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); };
  set('psfMode', 'mc'); set('mcKeV', 100); set('mcBeamA', 8); set('mcResist', 'CSAR'); set('mcResistNm', 250); set('mcFilm', 'SiO2'); set('mcFilmNm', 600); set('mcSub', 'Si');
  set('mcMaxN', ${N}); set('mcErr', 0); set('mcSeed', 7); set('mcEngine', '${engine}');
  document.getElementById('mcRun').click();
})()`;
const result = `(() => { const m = __workbench.app.project.psf.mc; if (!m || document.getElementById('mcRun').disabled) return null;
  return JSON.stringify({ engine: m.meta.engine, n: m.meta.summary.electrons, ms: m.meta.ms, eta: m.meta.summary.eta_BSE, fit: m.fit, r: m.r, f: m.f, relErr: m.relErr }); })()`;

async function runIn(ev, sleep, engine) {
  await ev(`delete __workbench.app.project.psf.mc`);
  await ev(setup(engine));
  for (let k = 0; k < 600; k++) { await sleep(1000); const r = await ev(result); if (r) return JSON.parse(r); }
  throw new Error('the Monte Carlo did not finish');
}

section('Chrome: JavaScript and WebAssembly, the same run');
const page = await launch({ width: 1500, height: 1000 });
let js, wa;
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await page.eval(`__workbench.app.showTab('psf')`); await page.sleep(800);
  const ev = (e) => page.eval(e), sleep = (ms) => page.sleep(ms);
  js = await runIn(ev, sleep, 'js');
  wa = await runIn(ev, sleep, 'wasm');
  check('the WebAssembly engine ran (and the JavaScript one in the first run)', js.engine === 'js' && wa.engine === 'wasm', `${js.engine} / ${wa.engine}`);
  check('the same number of electrons', js.n === N && wa.n === N, `${js.n} / ${wa.n}`);
  const se = Math.sqrt(js.eta * (1 - js.eta) / N);
  check('backscatter yield η_BSE equal within 3 σ', Math.abs(wa.eta - js.eta) < 3 * Math.SQRT2 * se, `${js.eta.toFixed(4)} / ${wa.eta.toFixed(4)} (σ ${se.toFixed(4)})`);
  const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
  check('the fitted PSF: β within 3 %, η within 3 %, α within 10 %', rel(wa.fit.beta, js.fit.beta) < 0.03 && rel(wa.fit.eta, js.fit.eta) < 0.03 && rel(wa.fit.alpha, js.fit.alpha) < 0.10,
    `β ${(js.fit.beta / 1000).toFixed(2)} / ${(wa.fit.beta / 1000).toFixed(2)} µm, η ${js.fit.eta.toFixed(3)} / ${wa.fit.eta.toFixed(3)}, α ${js.fit.alpha.toFixed(2)} / ${wa.fit.alpha.toFixed(2)} nm`);
  // the radial curve, bin by bin, where both are well sampled: the difference against their combined error
  let worst = 0, used = 0;
  for (let i = 0; i < Math.min(js.r.length, wa.r.length); i++) {
    const e1 = js.relErr[i], e2 = wa.relErr[i];
    if (!(e1 < 0.05 && e2 < 0.05) || !(js.f[i] > 0)) continue;
    const z = Math.abs(wa.f[i] - js.f[i]) / Math.hypot(e1 * js.f[i], e2 * wa.f[i]); used++;
    worst = Math.max(worst, z);
  }
  check('the PSF curve bin by bin within 4 σ (bins with < 5 % error)', used > 20 && worst < 4, `${used} bins, worst ${worst.toFixed(2)} σ`);
  const rj = N / (js.ms / 1000), rw = N / (wa.ms / 1000);
  check('WebAssembly is faster', rw > rj, `${Math.round(rj).toLocaleString()} → ${Math.round(rw).toLocaleString()} electrons/s (× ${(rw / rj).toFixed(2)}), ${(js.ms / 1000).toFixed(1)} → ${(wa.ms / 1000).toFixed(1)} s`);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) { check('Chrome run completed', false, String(e && e.stack || e)); } finally { await page.close(); }

section('WebKit (iPhone, iPad): the WebAssembly engine there too');
try {
  const build = path.join(process.env.LOCALAPPDATA || '', 'ebl-workbench-electron');
  const { webkit, devices } = createRequire(path.join(build, 'noop.js'))('playwright');
  const b = await webkit.launch(), ctx = await b.newContext({ ...devices['iPad Pro 11'] });
  await ctx.route('https://ebw.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(SIMS_DIR, 'EBL Workbench.html')) }));
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://ebw.test/EBL%20Workbench.html?fresh=1'); await p.waitForFunction(() => !!window.__workbench);
  await p.evaluate(() => window.__workbench.app.showTab('psf')); await p.waitForTimeout(800);
  const w = await runIn((e) => p.evaluate(e), (ms) => p.waitForTimeout(ms), 'wasm');
  check('WebKit runs the WebAssembly Monte Carlo, with the same physics', w.engine === 'wasm' && w.n === N && Math.abs(w.eta - wa.eta) < 0.02 && Math.abs(w.fit.beta - wa.fit.beta) / wa.fit.beta < 0.03, `${w.engine}, ${w.n} e⁻, η ${w.eta.toFixed(4)}, β ${(w.fit.beta / 1000).toFixed(2)} µm, ${Math.round(N / (w.ms / 1000)).toLocaleString()} e⁻/s (${await p.evaluate(() => navigator.hardwareConcurrency)} threads)`);
  check('no errors in WebKit', errs.length === 0, errs.slice(0, 2).join(' | '));
  await b.close();
} catch (e) { check('WebKit run completed', false, String(e && e.stack || e)); }
summary('GW2 the Monte Carlo as WebAssembly');
