// Fracture & correct on the heavy pattern in the real page (helper workers) against the same
// correction computed in one node thread: time, and whether the result is the same.
//   node test/probe-par-browser.mjs [default|mc]
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './cdp.js';
import { pageUrl, SIMS_DIR } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject, projectToJSON } from '../src/core/project.js';

const which = process.argv[2] || 'default';
const psf = which === 'mc' ? JSON.parse(fs.readFileSync(path.join(process.env.TEMP || '.', 'ebw-mcpsf.json'), 'utf8')) : demoProject().psf;
const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
let t0 = Date.now();
const ref = fractureCorrect({ library, psf }, {});
const tNode = (Date.now() - t0) / 1000;
console.log(`node, one thread: ${tNode.toFixed(1)} s, ${ref.stats.fragments} fragments, ${ref.stats.iterations} iterations, outline rms ${(100 * ref.stats.outlineRms).toFixed(3)} %`);

const page = await launch({ width: 1600, height: 1000 });
try {
  await page.goto(pageUrl('?fresh=1'));
  await page.eval(`new Promise((r) => { const t = setInterval(() => { if (window.__workbench) { clearInterval(t); r(); } }, 50); })`);
  await page.eval(`window.confirm = () => true`);
  await page.eval(`__workbench.openText(${JSON.stringify(projectToJSON({ library, psf }))}, 'heavy.ebw.json')`);
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
  await page.eval(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); })()`);
  t0 = Date.now();
  await page.clickEl('#exFrRun');
  let ok = false;
  for (let i = 0; i < 4000; i++) { if (await page.eval(`/Done|failed|rror/.test(document.getElementById('exFrStatus').textContent)`)) { ok = true; break; } await page.sleep(250); }
  const tPage = (Date.now() - t0) / 1000;
  const st = await page.eval(`document.getElementById('exFrStatus').textContent`);
  const tbl = await page.eval(`document.getElementById('exFrTable').textContent`);
  console.log(`page, helper workers: ${tPage.toFixed(1)} s — ${st.slice(0, 140)}`);
  console.log(`   ${tbl.replace(/\s+/g, ' ').slice(0, 400)}`);
  // the page's result against node's: writing doses fragment by fragment
  await page.clickEl('#exFrApply'); await page.sleep(300);
  const info = await page.eval(`(() => { const w = __workbench.app.project.writing; if (!w) return null; const L = w.library; return { native: w.stats?.native, helpers: w.stats?.helpers, doses: L.cells[L.top].shapes.map((s) => s.writeDose), fi: L.cells[L.top].shapes.filter((s) => 'fi' in s).length }; })()`);
  if (info) {
    const a = ref.library.cells[ref.library.top].shapes.map((s) => s.writeDose), b = info.doses;
    let worst = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) worst = Math.max(worst, Math.abs(a[i] / b[i] - 1));
    console.log(`   ${b.length} vs ${a.length} writing shapes; worst dose difference from one thread ${(100 * worst).toFixed(3)} %; helper workers ${info.helpers}; requests done by the native core ${info.native}; shapes still carrying the internal index ${info.fi}`);
  } else console.log('   no writing data in the page');
  console.log(`   console errors: ${page.consoleErrors.length ? page.consoleErrors.join(' | ').slice(0, 300) : 'none'}`);
} finally { await page.close(); }
