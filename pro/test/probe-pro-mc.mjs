import path from 'node:path';
import { spawn } from 'node:child_process';
import { launch } from './cdp.js';
const server = spawn(process.execPath, ['desktop/server.mjs', '--port', '8096', '--no-open'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const page = await launch({ width: 1400, height: 900, strict: true });
try {
  await page.goto('http://127.0.0.1:8096/EBL%20Workbench.html?fresh=1');
  await page.sleep(1500);
  const r = await page.eval(`(async () => {
    const out = {}; let t = performance.now();
    const n = __workbench.native(); await n.ready; out.ready = performance.now() - t;
    t = performance.now(); const r1 = await n.request('echo', { n: 10 }); out.echo = performance.now() - t;
    t = performance.now(); const r2 = await n.request('mcBatches', { perBatch: 800, seed: 1, from: 0, count: 1, threads: 1 }).catch((e) => e.message); out.batchNoInit = performance.now() - t;
    return out; })()`);
  console.log(JSON.stringify(r));
  // the PSF tab's run, timed by phases through the progress callback
  await page.eval(`window.__ph = []; const tab = __workbench.psfTab; window.__t0 = performance.now();`);
  await page.clickEl('#tabs button[data-tab="psf"]'); await page.sleep(300);
  for (const [id, v] of [['psfMode', 'mc'], ['mcKeV', 50], ['mcMaxN', 400000], ['mcErr', 0]]) await page.eval(`(() => { const e = document.getElementById('${id}'); e.value = '${v}'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
  await page.eval(`window.__t0 = performance.now(); window.__st = []; new MutationObserver(() => window.__st.push([Math.round(performance.now() - window.__t0), (document.getElementById('mcStatus') || {}).textContent?.slice(0, 80)])).observe(document.body, { subtree: true, childList: true, characterData: true });`);
  await page.clickEl('#mcRun');
  const t0 = Date.now(); while (Date.now() - t0 < 300000 && !(await page.eval(`!!(__workbench.app.project.psf.mc && !document.getElementById('mcRun').disabled)`))) await page.sleep(100);
  console.log('PRO wall ' + (Date.now() - t0) + ' ms; progress line: ' + await page.eval('document.getElementById("mcProgress").textContent'));
} finally { await page.close(); server.kill(); }
