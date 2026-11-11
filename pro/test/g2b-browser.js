// Gate G2 (browser part) — PSF and Exposure tabs and the GPU surface plot in the built file,
// headless Chrome, real clicks. Screenshots in test/out/.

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
const blank = async (sel) => page.eval(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 240 || d[i+1] < 240 || d[i+2] < 240) n++; return n; })()`);

try {
  await page.goto(pageUrl('?fresh=1'));
  check('loads without errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));

  section('PSF tab');
  await tab('psf');
  const sum = await page.eval(`document.getElementById('psfSummary').textContent`);
  check('default PSF: α 8.05 nm, β 31.2 µm, η 0.7 (100 keV Si)', /α = 8\.05 nm/.test(sum) && /β = 31\.200 µm/.test(sum) && /η = 0\.700/.test(sum), sum.slice(0, 80));
  check('log–log plot and cumulative plot are drawn', (await blank('#psfPlot')) > 2000 && (await blank('#psfCum')) > 1000);
  await page.eval(`(() => { const e = document.getElementById('psfKeV'); e.value = 30; e.dispatchEvent(new Event('input')); })()`);
  const s30 = await page.eval(`document.getElementById('psfSummary').textContent`);
  check('30 keV → β 3.99 µm (Figure 17 interpolation)', /β = 3\.98[5-9] µm|β = 3\.99\d µm/.test(s30), s30.slice(0, 60));
  await page.clickEl('#psfKeep');
  await page.eval(`(() => { const e = document.getElementById('psfKeV'); e.value = 100; e.dispatchEvent(new Event('input')); })()`);
  const v0 = await page.eval(`${W}.app.version`);
  check('PSF changes bump the project version', v0 >= 2, `version ${v0}`);

  section('PSF models');
  await page.eval(`(() => { const e = document.getElementById('psfMode'); e.value = 'manual'; e.dispatchEvent(new Event('change')); })()`);
  await page.eval(`(() => { const e = document.getElementById('psfModel'); e.value = 'gauss-exp'; e.dispatchEvent(new Event('change')); })()`);
  const sm = await page.eval(`document.getElementById('psfSummary').textContent`);
  check('manual → Double Gaussian + exponential: summary names the model and shows γ, ν', /exponential/.test(sm) && /γ = /.test(sm) && /ν = /.test(sm), sm.slice(0, 120));
  const midVisible = await page.eval(`document.getElementById('psfMidRow').style.display !== 'none' && /decay length/.test(document.getElementById('psfGLabel').textContent)`);
  check('γ, ν row shown with the exponential label', midVisible);
  const expTerm = await page.eval(`${W}.psfTab.current().gauss.some(t => t.kind === 'exp')`);
  check('the PSF in use has an exponential term', expTerm);
  await page.screenshot(path.join(OUT, 'g2b-01-psf.png'));
  // a "Monte Carlo" table: the current PSF sampled, used through its fit
  await page.eval(`(() => { const c = ${W}.psfTab.current(); ${W}.app.project.psf = { ...${W}.app.project.psf, mode: 'table', table: { r: Array.from(c.r), f: Array.from(c.f), meta: { file: 'mc.csv' }, model: 'gauss-exp', useFit: true, source: { name: 'mc.csv', text: '', rUnit: 'nm', valueMode: 'per-area', binEdges: 'geometric', model: 'gauss-exp' } } }; ${W}.psfTab.show(); })()`);
  const st = await page.eval(`document.getElementById('psfSummary').textContent`);
  check('table + use-fit: summary says "fit of the table"', /fit of the table/.test(st), st.slice(0, 100));
  const ft = await page.eval(`document.getElementById('psfFitTable').textContent`);
  check('all three model fits listed with rms', /DG/.test(ft) && /TG/.test(ft) && /DG\+exp/.test(ft) && /%/.test(ft), ft.slice(0, 80));
  const useFit = await page.eval(`document.getElementById('psfUseFit').checked && !!${W}.psfTab.current().gauss`);
  check('use-fit checkbox reflects the setting and the PSF in use is analytic', useFit);
  await page.screenshot(path.join(OUT, 'g2b-01b-psf-table.png'));
  // power-Gaussian and spline, each started from the Monte Carlo suggestion
  const setSel = (id, v) => page.eval(`(() => { const e = document.getElementById('${id}'); e.value = '${v}'; e.dispatchEvent(new Event('change')); })()`);
  await setSel('psfMode', 'manual');
  await setSel('psfSugE', '30');
  await setSel('psfModel', 'plg');
  const plg = await page.eval(`(() => ({ sum: document.getElementById('psfSummary').textContent, pShown: document.getElementById('psfPBox').style.display !== 'none', p: +document.getElementById('psfP').value, table: !${W}.psfTab.current().gauss && !!${W}.psfTab.current().fit }))()`);
  check('manual → Power-Gaussian: the 30 keV suggestion fills α, β, η and p; the PSF is a table', /Power-Gaussian/.test(plg.sum) && /p = 2[.][0-9][0-9]/.test(plg.sum) && plg.pShown && plg.p > 1.5 && plg.p < 4 && plg.table, `${plg.sum.slice(0, 80)} p ${plg.p}`);
  await setSel('psfModel', 'spline');
  const spl = await page.eval(`(() => ({ sum: document.getElementById('psfSummary').textContent, info: document.getElementById('psfSplineInfo').textContent, alphaHidden: document.getElementById('psfA').closest('div').parentElement.style.display === 'none' }))()`);
  check('manual → Spline-based: knots from the Monte Carlo, α/β/η fields hidden', /[0-9]+ knots/.test(spl.sum) && /knots from the Monte Carlo at 30 keV/.test(spl.info) && spl.alphaHidden, spl.info.slice(0, 80));
  await setSel('psfModel', 'double'); await setSel('psfSugE', '100');
  await page.eval(`document.getElementById('psfSugUse').click()`);
  const dgB = await page.eval(`+document.getElementById('psfB').value`);
  check('Use: the double-Gaussian suggestion at 100 keV (β ≈ 27 µm from the Monte Carlo)', dgB > 20 && dgB < 35, `β ${dgB} µm`);
  await page.screenshot(path.join(OUT, 'g2b-01c-psf-suggest.png'));
  await page.eval(`(() => { ${W}.app.project.psf = { ...${W}.app.project.psf, mode: 'scaling', energyKeV: 100 }; ${W}.psfTab.show(); })()`);
  check('back to the analytic PSF', /8\.05 nm/.test(await page.eval(`document.getElementById('psfSummary').textContent`)));

  section('Exposure tab');
  await tab('exposure');
  check('heat map computed', await waitFor(`${W}.exposureTab.state.heat`), await page.eval(`document.getElementById('exStatus').textContent`));
  check('heat map visible on the canvas', (await blank('#exCanvas')) > 20000);
  check('profile computed (401 exact points)', await waitFor(`${W}.exposureTab.state.prof`));
  const prof = await page.eval(`(() => { const p = ${W}.exposureTab.state.prof; return { n: p.delivered.length, maxD: Math.max(...p.delivered), maxT: Math.max(...p.designed) }; })()`);
  check('profile: delivered peaks below the 100 µC/cm² target (proximity loss)', prof.n === 401 && prof.maxD < prof.maxT && prof.maxD > 50, JSON.stringify(prof));
  // readout under the pad centre (demo pad at (50, −60) µm)
  const pc = await page.eval(`(() => { const p = ${W}.exposureTab._test.w2s(50000, -60000); const r = document.getElementById('exCanvas').getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; })()`);
  await page.mouse('mouseMoved', pc.x, pc.y, { buttons: 0 });
  await waitFor(`/Delivered: <b>/.test(document.getElementById('exReadout').innerHTML)`, 5000);
  const ro = await page.eval(`document.getElementById('exReadout').textContent`);
  const del = parseFloat((ro.match(/Delivered: ([\d.]+)/) || [])[1]);
  check('readout over the pad centre: designed 100, delivered ≈ 80–100', /Designed: 100\.00/.test(ro) && del > 75 && del < 100, ro.replace(/\s+/g, ' ').slice(0, 120));
  await page.screenshot(path.join(OUT, 'g2b-02-exposure.png'));

  section('Correction, apply, undo');
  await page.eval(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'shape'; e.dispatchEvent(new Event('change')); })()`); await page.clickEl('#exRun');
  check('correction converges', await waitFor(`/Converged/.test(document.getElementById('exPcStatus').textContent)`, 60000), await page.eval(`document.getElementById('exPcStatus').textContent`));
  await page.clickEl('#exApply');
  const corr = await page.eval(`${W}.app.project.library.cells.TOP.shapes.filter(s => s.writeDose != null).length`);
  check('Apply writes doses into the shapes', corr >= 7, `${corr} shapes corrected`);
  const iso = await page.eval(`(() => { const sh = ${W}.app.project.library.cells.TOP.shapes; const line = sh.find(s => Math.abs(s.cx - 205000) < 1); const pad = sh.find(s => Math.abs(s.cx - 50000) < 1); return { line: line.writeDose, pad: pad.writeDose }; })()`);
  check('isolated 3 µm line gets more dose than the 50 µm pad', iso.line > iso.pad, JSON.stringify(iso));
  await page.sleep(400);
  check('profile shows the uncorrected curve after Apply', await waitFor(`${W}.exposureTab.state.prof && ${W}.exposureTab.state.prof.uncorrected`, 10000) || (await page.eval(`${W}.exposureTab._test.computeProfile().then(() => !!${W}.exposureTab.state.prof.uncorrected)`)));
  await page.screenshot(path.join(OUT, 'g2b-03-corrected.png'));
  await tab('layout');
  await page.key('z', { modifiers: 2, code: 'KeyZ' });
  const after = await page.eval(`${W}.app.project.library.cells.TOP.shapes.filter(s => s.writeDose != null).length`);
  check('Ctrl+Z in Pattern Studio undoes the correction', after === 0, `${after}`);
  await tab('exposure');

  section('Ideal (Wiener) correction');
  await page.clickEl('#exWiener');
  check('Wiener result reports negative dose', await waitFor(`/negative dose/.test(document.getElementById('exWStatus').textContent)`, 30000), await page.eval(`document.getElementById('exWStatus').textContent`));

  section('GPU surface plot');
  // the 3D panel is always present (2026-10-02); it computes only on Update
  check('3D panel present without a toggle', await page.eval(`!document.getElementById('ex3D') && getComputedStyle(document.getElementById('ex3DPanel')).display !== 'none'`));
  await page.clickEl('#ex3Update');
  check('3D panel computes a 512 surface', await waitFor(`/512 × \\d+ points/.test(document.getElementById('ex3Status').textContent)`, 60000), await page.eval(`document.getElementById('ex3Status').textContent`));
  await page.eval(`document.getElementById('ex3DPanel').scrollIntoView()`);
  await page.sleep(300);
  const glPix = await page.eval(`(() => { const c = document.getElementById('ex3Canvas'); const g = c.getContext('webgl2'); const px = new Uint8Array(4 * 200 * 200); g.readPixels(c.width/2 - 100, c.height/2 - 100, 200, 200, g.RGBA, g.UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] < 230 || px[i+1] < 230 || px[i+2] < 230) n++; return n; })()`);
  check('surface is drawn (WebGL2, non-white pixels in the centre)', glPix > 5000, `${glPix} of 40000`);
  await page.screenshot(path.join(OUT, 'g2b-04-3d-512.png'));
  await page.eval(`(() => { const e = document.getElementById('ex3Res'); e.value = '1024'; e.dispatchEvent(new Event('change')); })()`);
  check('changing the resolution greys the surface out with ↻ instead of recomputing', await page.eval(`getComputedStyle(document.querySelector('#ex3Canvas').parentElement.querySelector('.stale-ov')).display === 'flex'`));
  await page.clickEl('#ex3Update');
  check('1024 surface computes', await waitFor(`/1024 × \\d+ points/.test(document.getElementById('ex3Status').textContent)`, 120000), await page.eval(`document.getElementById('ex3Status').textContent`));
  const drawMs = await page.eval(`(() => { const s = ${W}.exposureTab.state.surface; const t0 = performance.now(); const c = document.getElementById('ex3Canvas').getContext('webgl2'); const px = new Uint8Array(4); for (let k = 0; k < 5; k++) { s.draw(); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); } return (performance.now() - t0) / 5; })()`);
  console.log(`   1024² surface: ${drawMs.toFixed(0)} ms per draw on SwiftShader (software GL); ${await page.eval(`document.getElementById('ex3Status').textContent`)}`);
  check('1024² surface redraw is interactive even on software GL (< 1 s)', drawMs < 1000, `${drawMs.toFixed(0)} ms`);
  await page.screenshot(path.join(OUT, 'g2b-05-3d-1024.png'));
  // the 3D view has its own ceiling, separate from the map's Max (2026-10-02)
  const S3 = `${W}.exposureTab.state.surface`;
  const maxOf = () => page.eval(`${S3}.getOptions().max`), dataMax = await page.eval(`${W}.exposureTab.state.surface3Max`);
  check('3D ceiling defaults to auto = the data maximum', await page.eval(`document.getElementById('ex3Auto').checked && document.getElementById('ex3Max').disabled`) && Math.abs((await maxOf()) - dataMax) < 1e-9, `${(await maxOf()).toFixed(1)} vs data max ${dataMax.toFixed(1)}`);
  await page.eval(`(() => { const a = document.getElementById('exAuto'); a.checked = false; a.dispatchEvent(new Event('change')); const m = document.getElementById('exMax'); m.value = '7'; m.dispatchEvent(new Event('input')); })()`);
  await page.sleep(300);
  const mapLamp = await page.eval(`(() => { const e = document.getElementById('exCutLamp'); return e.style.display !== 'none' && /% cut/.test(e.textContent) ? e.textContent : ''; })()`);
  check('map: red lamp when max 7 cuts the colours', !!mapLamp, mapLamp || 'lamp off');
  check("the map's Max no longer moves the 3D ceiling", Math.abs((await maxOf()) - dataMax) < 1e-9, `${(await maxOf()).toFixed(1)}`);
  await page.eval(`(() => { const a = document.getElementById('ex3Auto'); a.checked = false; a.dispatchEvent(new Event('change')); const m = document.getElementById('ex3Max'); m.value = '33'; m.dispatchEvent(new Event('input')); })()`);
  check('a fixed 3D ceiling is applied and the status says the surface is cut', (await maxOf()) === 33 && /cut flat at the ceiling 33/.test(await page.eval(`document.getElementById('ex3Status').textContent`)), await page.eval(`document.getElementById('ex3Status').textContent`));
  const lamp3 = await page.eval(`(() => { const e = document.getElementById('ex3CutLamp'); return e.style.display !== 'none' && /% cut/.test(e.textContent) ? e.textContent : ''; })()`);
  check('3D: red lamp when the ceiling 33 cuts the surface', !!lamp3, lamp3 || 'lamp off');
  await page.clickEl('#ex3CutLamp'); await page.sleep(200);
  check('clicking the 3D lamp ticks auto and the lamp goes out', await page.eval(`document.getElementById('ex3Auto').checked && document.getElementById('ex3CutLamp').style.display === 'none'`));
  await page.clickEl('#exCutLamp'); await page.sleep(300);
  check('clicking the map lamp ticks auto and the lamp goes out', await page.eval(`document.getElementById('exAuto').checked && document.getElementById('exCutLamp').style.display === 'none'`));
  await page.eval(`(() => { const a = document.getElementById('ex3Auto'); a.checked = true; a.dispatchEvent(new Event('change')); const e = document.getElementById('exAuto'); e.checked = true; e.dispatchEvent(new Event('change')); })()`);
  check('back to auto restores the data maximum and clears the note', Math.abs((await maxOf()) - dataMax) < 1e-9 && !/cut flat/.test(await page.eval(`document.getElementById('ex3Status').textContent`)));

  check('no console errors during the run', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G2 browser') ? 1 : 0;
