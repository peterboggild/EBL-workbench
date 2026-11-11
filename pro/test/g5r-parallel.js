// Gate: Fracture & correct in the page uses helper workers for the heavy part, and gives exactly what
// one thread gives. Heavy course pattern (6 090 shapes, ~200 000 outline samples), default PSF.
//   node test/g5r-parallel.js
import fs from 'node:fs';
import path from 'node:path';
import { check, section, summary, pageUrl, SIMS_DIR } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject, projectToJSON } from '../src/core/project.js';

const psf = demoProject().psf;
const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
section('One thread (node)');
let t0 = Date.now();
const ref = fractureCorrect({ library, psf }, {});
const tNode = (Date.now() - t0) / 1000;
check('contour fit on the heavy pattern converges', ref.stats.converged, `${tNode.toFixed(1)} s, ${ref.stats.fragments} fragments, ${ref.stats.samples} samples, outline rms ${(100 * ref.stats.outlineRms).toFixed(2)} %`);

section('The page, with helper workers');
const { launch } = await import('./cdp.js');
// strict: as a student's Chrome opens the file (origin 'null'; helpers must be started by the page)
const page = await launch({ width: 1600, height: 1000, strict: true });
try {
  await page.goto(pageUrl('?fresh=1'));
  await page.eval(`new Promise((r) => { const t = setInterval(() => { if (window.__workbench) { clearInterval(t); r(); } }, 50); })`);
  await page.eval(`window.confirm = () => true`);
  await page.eval(`__workbench.openText(${JSON.stringify(projectToJSON({ library, psf }))}, 'heavy.ebw.json')`);
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
  await page.eval(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); for (const [id, v] of [['exFrFit', 'contour'], ['exFrAcc', '25'], ['exFrCornerFrac', '0.5']]) { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); } })()`);
  t0 = Date.now();
  await page.clickEl('#exFrRun');
  let done = false;
  for (let i = 0; i < 2400; i++) { if (await page.eval(`/Done|rror/.test(document.getElementById('exFrStatus').textContent)`)) { done = true; break; } await page.sleep(250); }
  const tPage = (Date.now() - t0) / 1000;
  check('the correction finishes in the page', done && /Done/.test(await page.eval(`document.getElementById('exFrStatus').textContent`)), `${tPage.toFixed(1)} s (one thread: ${tNode.toFixed(1)} s)`);
  await page.clickEl('#exFrApply'); await page.sleep(300);
  const info = await page.eval(`(() => { const w = __workbench.app.project.writing; if (!w) return null; const L = w.library; return { helpers: w.stats?.helpers, doses: L.cells[L.top].shapes.map((s) => s.writeDose), fi: L.cells[L.top].shapes.filter((s) => 'fi' in s).length }; })()`);
  check('helper workers were used', info && info.helpers >= 2, `${info?.helpers} helpers`);
  const a = ref.library.cells[ref.library.top].shapes.map((s) => s.writeDose), b = info?.doses || [];
  let worst = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) worst = Math.max(worst, Math.abs(a[i] / b[i] - 1));
  check('the same writing data as one thread (every fragment dose within 1e-9)', b.length === a.length && worst < 1e-9, `${b.length} fragments, worst ${worst.toExponential(1)}`);
  check('no internal fragment index left on the writing shapes', info && info.fi === 0);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G5R parallel correction') ? 1 : 0;
