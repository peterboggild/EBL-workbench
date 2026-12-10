// Gate GW0 (2026-12-10) — the browser version in WebKit, Safari's engine (the only engine on iPhone and iPad), with
// iPad and iPhone screens and touch (PLAN-ELECTRON-WASM.md, stage W0). Playwright's WebKit on Windows is not iOS
// Safari (no iOS memory limits, a different JIT), but it shares the engine and its Web API support, which is
// what breaks first. Loads the page (EBW_URL, default the built page over a local server), opens the SQUID
// example, replays a Fab Studio flow, runs the wafer correction (Web Workers in workers) and a short Monte Carlo.
//   node test/gw0-webkit.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { check, section, summary, SIMS_DIR } from './lib.js';

const build = path.join(process.env.LOCALAPPDATA || '', 'ebl-workbench-electron');
const { webkit, devices } = createRequire(path.join(build, 'noop.js'))('playwright');
const squid = fs.readFileSync(path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json'), 'utf8');
// the built page over http (iOS cannot open file:// pages either)
const srv = http.createServer((req, res) => {
  const f = path.join(SIMS_DIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'EBL Workbench.html');
  if (!f.startsWith(SIMS_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
// served as a web site would serve it (https, not this computer), answered from the files by Playwright
const URL0 = process.env.EBW_URL || 'https://ebw.test/EBL%20Workbench.html';
const serveSite = (ctx) => ctx.route('https://ebw.test/**', (route) => {
  const f = path.join(SIMS_DIR, decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, ''));
  if (!f.startsWith(SIMS_DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream', body: fs.readFileSync(f) });
});

const browser = await webkit.launch();
try {
  for (const name of ['iPad Pro 11', 'iPhone 15 Pro']) {
    section(`${name} (WebKit ${browser.version()})`);
    const ctx = await browser.newContext({ ...devices[name] });
    if (!process.env.EBW_URL) await serveSite(ctx);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'fresh=1', { timeout: 60000 });
    await page.waitForFunction(() => !!window.__workbench, null, { timeout: 60000 });
    const ui = await page.evaluate(() => ({ tabs: document.querySelectorAll('#tabs button').length, w: innerWidth, h: innerHeight, cores: navigator.hardwareConcurrency, wasm: typeof WebAssembly === 'object', sab: typeof SharedArrayBuffer !== 'undefined', coi: self.crossOriginIsolated === true }));
    check('the page loads, every tab there', ui.tabs >= 8, `${ui.w} × ${ui.h} css px, ${ui.tabs} tabs, hardwareConcurrency ${ui.cores}, WebAssembly ${ui.wasm}, SharedArrayBuffer ${ui.sab} (cross-origin isolated ${ui.coi})`);
    await page.evaluate((t) => window.__workbench.openText(t, 'squid.ebw.json'), squid);
    await page.waitForTimeout(800);
    // Fab Studio: the 2D contact flow
    await page.evaluate(() => window.__workbench.app.showTab('fab'));
    await page.evaluate(async () => { await window.__workbench.fabTab._test.openFlow('f3'); });
    const fab = await page.waitForFunction(() => { const T = window.__workbench.fabTab, f = T._test.fabStore().flows.find((x) => x.id === 'f3'); return T.state.flow.length === f.recipe.steps.length && !/Replaying/.test(document.getElementById('fabStatus').textContent) ? { n: T.state.flow.length, ok: T.state.flow.every((s) => s.ok !== false), au: T.engine.state.grid[0].includes(25) } : false; }, null, { timeout: 120000 }).then((h) => h.jsonValue()).catch((e) => ({ error: e.message }));
    check('Fab Studio replays the SQUID contact flow (gold and aluminium in place)', fab.n === 24 && fab.ok && fab.au, JSON.stringify(fab));
    await page.evaluate(() => window.__fabPlay.showAfter(5)); await page.waitForTimeout(500);
    check('… and steps back through it', (await page.evaluate(() => window.__fabPlay.state().viewAt)) === 5);
    await page.evaluate(() => window.__fabPlay.leaveView());
    // the wafer correction: the exposure worker and its helper workers
    await page.evaluate(() => window.__workbench.app.showTab('exposure')); await page.waitForTimeout(1200);
    const t0 = Date.now();
    await page.evaluate(() => { const e = document.getElementById('exPcMethod'); e.value = 'fracLR'; e.dispatchEvent(new Event('change')); document.getElementById('exFrRun').click(); });
    const fr = await page.waitForFunction(() => !document.getElementById('exFrRun').disabled && (document.getElementById('exFrStatus').innerText || '').length > 0 ? { status: document.getElementById('exFrStatus').innerText.slice(0, 160), table: (document.getElementById('exFrTable')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300) } : false, null, { timeout: 300000, polling: 1000 }).then((h) => h.jsonValue()).catch((e) => ({ error: e.message }));
    check('the SQUID wafer is fractured and corrected (workers inside workers)', /^Done/.test(fr.status || '') && /1 context classes/.test(fr.table || ''), `${((Date.now() - t0) / 1000).toFixed(0)} s · ${fr.status || fr.error} · ${(fr.table || '').slice(0, 140)}`);
    // a short Monte Carlo in the PSF tab (its own workers)
    await page.evaluate(() => window.__workbench.app.showTab('psf')); await page.waitForTimeout(800);
    await page.evaluate(() => { const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }; set('mcMaxN', '20000'); set('mcErr', '5'); document.getElementById('mcRun').click(); });
    const mc = await page.waitForFunction(() => { const m = window.__workbench.app.project.psf.mc; return m && !document.getElementById('mcRun').disabled ? { n: m.meta?.summary?.electrons, eta: m.meta?.summary?.eta_BSE, beta: m.fit?.beta } : false; }, null, { timeout: 300000, polling: 1000 }).then((h) => h.jsonValue()).catch((e) => ({ error: e.message }));
    check('a Monte Carlo PSF runs', mc.n > 1000 && mc.beta > 10000, JSON.stringify(mc));
    check('no errors in the page', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
} catch (e) {
  check('WebKit run completed', false, String(e && e.stack || e));
} finally { await browser.close(); srv.close(); }
summary('GW0 the browser version in WebKit (iPad, iPhone)');
