// Probe (2026-12-10): the SQUID project as saved before exposures existed (both junction layers in exposure 1):
// run Fracture & correct and shoot the result panel (the overlap note), then show the Exposure field in
// Pattern Studio with Junction layer 2 active, set it to 2, correct again and shoot the per-exposure summary.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const SHOTS = process.env.SHOTS;
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1300 });
const ev = (e) => page.eval(e);
const correct = async () => {
  await ev(`__workbench.app.showTab('exposure')`); await page.sleep(1200);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'fracLR'; e.dispatchEvent(new Event('change')); })()`);
  await ev(`document.getElementById('exFrRun').click()`);
  for (let k = 0; k < 900; k++) { await page.sleep(1000); if (!(await ev(`document.getElementById('exFrRun').disabled`))) break; }
  await page.sleep(500);
  return ev(`document.getElementById('exFrTable').innerText`);
};
const shootEl = async (sel, name) => {
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'start' })`); await page.sleep(400);
  await page.screenshot(path.join(SHOTS, name));
};
try {
  await page.goto(pageUrl('?fresh=1')); await ev('window.confirm = () => true'); await page.sleep(1500);
  const pj = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const l of pj.library.layers) delete l.exposure;                       // as saved before 2026-12-10
  await ev(`__workbench.openText(${JSON.stringify(JSON.stringify(pj))}, 'squid.ebw.json')`); await page.sleep(2500);
  console.log('--- old project (one exposure) ---\n' + (await correct()));
  if (SHOTS) await shootEl('#exFrTable', 'exp-1-old.png');
  // Pattern Studio: Junction layer 2 active → the Exposure field
  await ev(`__workbench.app.showTab('layout')`); await page.sleep(1200);
  await ev(`(() => { const rows = [...document.querySelectorAll('#layerList > div')]; const r = rows.find((d) => /Junction layer 2/.test(d.querySelector('input.name')?.value || '')); r.querySelector('input[type=radio]').click(); })()`);
  await page.sleep(500);
  console.log('Exposure field before:', await ev(`document.getElementById('layerExp').value`));
  await ev(`(() => { const e = document.getElementById('layerExp'); e.value = '2'; e.dispatchEvent(new Event('change')); })()`); await page.sleep(500);
  console.log('layer list meta:', await ev(`[...document.querySelectorAll('#layerList .meta')].map((m) => m.textContent).join(' | ')`));
  if (SHOTS) await shootEl('#layerList', 'exp-2-pattern.png');
  console.log('--- after setting exposure 2 ---\n' + (await correct()));
  if (SHOTS) await shootEl('#exFrTable', 'exp-3-split.png');
  console.log('console errors:', page.consoleErrors.slice(0, 3).join(' | ') || 'none');
} finally { await page.close(); }
