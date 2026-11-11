// Watches the "Fracture & correct" progress bar in the built page during a real-size run
// (2026-10-02). Prints every distinct stage label with its bar width and the clock text.
//   node test/probe-pec-bar.mjs <file.gds>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readGds } from '../src/core/gds/read.js';
import { defaultPsfSettings, projectToJSON } from '../src/core/project.js';
import { launch } from './cdp.js';
import { SIMS_DIR } from './lib.js';

const [file] = process.argv.slice(2);
const psf = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };
const library = readGds(fs.readFileSync(file), { nominalDose: 100 }).library;
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pathToFileURL(path.join(SIMS_DIR, 'EBL Workbench.html')).href + '?fresh=1');
  await ev(`__workbench.openText(${JSON.stringify(projectToJSON({ library, psf }))}, 'bar.ebw.json')`);
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(400);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); })()`);
  await page.clickEl('#exFrRun');
  const t0 = Date.now(); let last = '', widths = [], frozen = 0, lastClock = '';
  for (;;) {
    const s = await ev(`({ w: parseFloat(document.getElementById('exFrProgFill').style.width) || 0, st: document.getElementById('exFrProgStage').textContent, tm: document.getElementById('exFrProgTime').textContent, done: /Done/.test(document.getElementById('exFrStatus').textContent) })`);
    widths.push(s.w);
    if (s.tm === lastClock) frozen++; else frozen = 0; lastClock = s.tm;
    const key = s.st.replace(/\d[\d,.]*/g, '#');
    if (key !== last) { console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s  ${s.w.toFixed(0).padStart(3)} %  ${s.st}  [${s.tm}]`); last = key; }
    if (frozen > 8) { console.log('CLOCK FROZE for 2 s'); }
    if (s.done) break;
    if (Date.now() - t0 > 600000) { console.log('TIMEOUT'); break; }
    await page.sleep(250);
  }
  const mono = widths.every((w, i) => !i || w >= widths[i - 1]);
  console.log(`${widths.length} samples, ${new Set(widths.map(Math.round)).size} distinct widths, monotonic ${mono}, wall ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.screenshot(path.join(process.env.TEMP || '.', 'pec-bar.png'));
} finally { await page.close(); }
