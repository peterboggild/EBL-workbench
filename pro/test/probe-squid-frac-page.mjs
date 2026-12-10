// Probe: the Exposure tab's fractured correction on the SQUID wafer, in the page, as a user runs it
// (method from argv[2]: fracLR (default), frac, fracQuick). Prints the time, the stats and the status line.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const method = process.argv[2] || 'fracLR';
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  { const pj = JSON.parse(fs.readFileSync(file, 'utf8')); if (process.argv[3] === 'chip') pj.library.top = 'CHIP'; await ev(`__workbench.openText(${JSON.stringify(JSON.stringify(pj))}, 'squid.ebw.json')`); } await page.sleep(800);
  await ev(`__workbench.app.showTab('exposure')`); await page.sleep(1500);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = ${JSON.stringify(method)}; e.dispatchEvent(new Event('change')); })()`);
  await ev(`(() => { const e = document.getElementById('exFrScope'); if (e) { e.value = 'all'; e.dispatchEvent(new Event('change')); } })()`);
  const t0 = Date.now();
  await ev(`document.getElementById('exFrRun').click()`);
  let last = '';
  for (let k = 0; k < 900; k++) {
    await page.sleep(1000);
    const s = JSON.parse(await ev(`JSON.stringify({ busy: document.getElementById('exFrRun').disabled, status: document.getElementById('exFrStatus').innerText, prog: document.getElementById('exFrProgStage')?.textContent + ' ' + document.getElementById('exFrProgTime')?.textContent })`));
    if (s.prog !== last && k % 5 === 0) { console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${s.prog}`); last = s.prog; }
    if (!s.busy) { console.log(`finished after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${s.status}`); break; }
  }
  const st = await ev(`(() => { const t = document.getElementById('exFrTable'); return t ? t.innerText.slice(0, 1200) : ''; })()`);
  console.log(st);
  console.log('console errors:', page.consoleErrors.slice(0, 3).join(' | ') || 'none');
} finally { await page.close(); }
