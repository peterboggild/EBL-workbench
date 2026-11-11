// Gate G4 (browser part) — the built-in Monte Carlo in the PSF tab: Web Worker pool from a Blob
// URL, live curve, result stored in the project, use in the Exposure tab, reload. Headless Chrome.

import { pageUrl } from './lib.js';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(OUT, { recursive: true });
const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }

const page = await launch({ width: 1600, height: 1250 });
const W = '__workbench';
const waitFor = async (expr, ms = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.eval(`!!(${expr})`)) return true; await page.sleep(150); }
  return false;
};
const tab = async (name) => { await page.clickEl(`#tabs button[data-tab="${name}"]`); await page.sleep(200); };
const setVal = (id, v, ev = 'change') => page.eval(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(ev)})); })()`);
const text = (id) => page.eval(`document.getElementById(${JSON.stringify(id)}).textContent`);

try {
  await page.goto(pageUrl('?fresh=1'));
  check('loads without errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));

  section('Monte Carlo source');
  await tab('psf');
  await setVal('psfMode', 'mc');
  check('MC panel shown, no result yet → notes PSF stays in use', await page.eval(`document.getElementById('psfMC').style.display !== 'none'`) && /No result yet/.test(await text('mcInfo')) && /β = 31\.200 µm/.test(await text('psfSummary')));
  await setVal('mcKeV', 50); await setVal('mcMaxN', 60000); await setVal('mcErr', 1.5);
  await page.clickEl('#mcRun');
  check('progress reported while running', await waitFor(`/e⁻\\/s/.test(document.getElementById('mcProgress').textContent)`, 20000), await text('mcProgress'));
  const sawLive = await waitFor(`/Monte Carlo running/.test(document.getElementById('psfPlot').dataset.legend || '') || document.getElementById('mcStop').disabled === false`, 5000);
  await page.screenshot(path.join(OUT, 'g4b-01-running.png'));
  check('run finishes (≤ 60 k electrons, 1.5 % tail error)', await waitFor(`${W}.app.project.psf.mc && document.getElementById('mcRun').disabled === false`, 180000), await text('mcProgress'));
  check('Stop was enabled during the run', sawLive);
  const mc = await page.eval(`(() => { const m = ${W}.app.project.psf.mc; return { n: m.meta.summary.electrons, te: m.meta.summary.tailErr, eta: m.meta.summary.eta_BSE, beta: m.fit.beta, alpha: m.fit.alpha, fe: m.fit.eta, model: m.model, obj: m.objective, ms: m.meta.ms, len: m.r.length }; })()`);
  console.log('   ', JSON.stringify(mc));
  check('result stored in the project (mode mc, energy objective, DG+exp)', (await page.eval(`${W}.app.project.psf.mode`)) === 'mc' && mc.obj === 'energy' && mc.model === 'gauss-exp' && mc.len > 60);
  check('β at 50 keV on Si within 15 % of Owen Fig. 17 (9.3 µm)', Math.abs(mc.beta / 9300 - 1) < 0.15, `${(mc.beta / 1000).toFixed(2)} µm`);
  check('η_BSE for Si at 50 keV in 0.12–0.21 (Hunger–Küchler ≈ 0.16)', mc.eta > 0.12 && mc.eta < 0.21, mc.eta.toFixed(3));
  check('stopped on the tail-error target or the electron cap', mc.te < 0.015 || mc.n >= 60000, `${mc.n} e⁻, ${(100 * mc.te).toFixed(2)} %`);
  const sum = await text('psfSummary');
  check('summary shows the MC table and its fit', /table; fit rms/.test(sum), sum.slice(0, 120));
  check('MC info and the three-model fit table are shown', /Result in use/.test(await text('mcInfo')) && /DG\+exp/.test(await text('mcFitTable')));
  await page.screenshot(path.join(OUT, 'g4b-02-result.png'));

  section('Fit model, use fit');
  await setVal('mcFitModel', 'double');
  check('fit model change refits without rerunning', (await page.eval(`${W}.psfTab.current().fit.model`)) === 'double');
  await page.clickEl('#mcUseFit');
  check('use fit → the PSF in use is analytic', await page.eval(`!!${W}.psfTab.current().gauss && ${W}.psfTab.current().meta.source === 'fit'`));
  await page.clickEl('#mcUseFit');
  await setVal('mcFitModel', 'gauss-exp');
  await setVal('mcKeV', 100);
  check('changing an input marks the result as stale', /differ/.test(await text('mcProgress')));
  await setVal('mcKeV', 50);

  section('Exposure with the MC PSF');
  await tab('exposure');
  check('heat map computed with the MC table', await waitFor(`${W}.exposureTab.state.heat`, 60000), await text('exStatus'));
  check('profile computed', await waitFor(`${W}.exposureTab.state.prof`, 60000));
  await page.screenshot(path.join(OUT, 'g4b-03-exposure.png'));

  section('Persistence');
  await page.sleep(1500);   // autosave debounce
  await page.goto(pageUrl());
  await tab('psf');
  const back = await page.eval(`(() => { const p = ${W}.app.project.psf; return { mode: p.mode, n: p.mc?.meta?.summary?.electrons, keV: document.getElementById('mcKeV').value, src: ${W}.psfTab.current().meta.source }; })()`);
  check('reload restores the MC result and settings', back.mode === 'mc' && back.n === mc.n && back.keV === '50' && back.src === 'mc', JSON.stringify(back));

  section('Stop');
  await setVal('mcMaxN', 2000000); await setVal('mcErr', 0);
  await page.clickEl('#mcRun');
  await waitFor(`/e⁻\\/s/.test(document.getElementById('mcProgress').textContent)`, 20000);
  await page.sleep(1500);
  await page.clickEl('#mcStop');
  check('Stop ends the run early and keeps the partial result', await waitFor(`document.getElementById('mcRun').disabled === false && ${W}.app.project.psf.mc.meta.summary.stopped`, 30000), await text('mcProgress'));

  check('no console errors during the run', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G4 browser') ? 1 : 0;
