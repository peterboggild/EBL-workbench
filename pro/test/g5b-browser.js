// Gate G5 (browser part) — the Fab Studio tab in the built file: device areas from the demo
// layout, a 2D cut with a layout-dose exposure through to lift-off, undo/redo by replay, the 3D
// block sample, recipe persistence through autosave. Real clicks where it matters.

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
const W = '__workbench', F = `${W}.fabTab`;
const setVal = (id, v, ev = 'input') => page.eval(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(ev)})); })()`);
const auCount = () => page.eval(`(() => { const e = ${F}.engine; const s = e.state; let n = 0; for (let x = 0; x < s.W; x++) if (e.columnMaterials(0, x).some(c => c.m === 25)) n++; return n; })()`);
const nonWhite = (sel) => page.eval(`(() => { const c = document.querySelector(${JSON.stringify(sel)}); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i+3] > 0 && (d[i] < 240 || d[i+1] < 240 || d[i+2] < 240)) n++; return n; })()`);

try {
  await page.goto(pageUrl('?fresh=1'));
  check('loads without errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
  await page.clickEl('#tabs button[data-tab="fab"]');
  await page.sleep(300);

  section('Sample from a device area');
  const opts = await page.eval(`[...document.getElementById('fabSource').options].map(o => o.textContent)`);
  check('the two demo device areas are offered, plus the cut-line and a free sample', opts.length === 4 && /Line end \(3D\)/.test(opts[0]) && /Grating cut \(2D\)/.test(opts[1]), opts.join(' | '));
  await page.eval(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[1].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d', 'change');
  const info = await page.eval(`document.getElementById('fabSampleInfo').textContent`);
  check('2D cut at the normal budget: 25 nm voxels (44 µm / 2000 columns, rounded)', /25 nm/.test(info) && /1760 × 1/.test(info), info.slice(0, 120));
  await page.clickEl('#fabBuild');
  const built = await page.eval(`({ W: ${F}.engine.state.W, D: ${F}.engine.state.D, H: ${F}.engine.state.H })`);
  check('sample built: 1760 columns, 1 slice', built.W === 1760 && built.D === 1, JSON.stringify(built));

  section('Spin → expose with the layout dose → develop → deposit → lift-off');
  await setVal('fabStep', 'spinresist', 'change');
  await setVal('fpPreset', 'PMMA', 'change');
  await setVal('fpRThick', 80);
  await page.clickEl('#fabRun'); await page.sleep(200);
  check('spin step ran', (await page.eval(`${F}.state.flow.length`)) === 1 && (await page.eval(`document.getElementById('fabStep').value`)) === 'expose', 'the form moved on to Expose');
  await setVal('fpSource', 'layout', 'change');
  await setVal('fpScale', 8);
  await page.eval(`${F}._test.runStep()`);
  const st2 = await page.eval(`document.getElementById('fabStatus').textContent`);
  check('exposure with the layout dose ran (dose fetched from the exposure worker)', /layout dose/.test(st2), st2);
  const dose = await page.eval(`(() => { const rs = ${F}.engine.state.resistStates[0]; const dm = rs.doseMaps[0]; let mx = 0, mn = 1e9; for (const v of dm) { if (v > mx) mx = v; if (v < mn) mn = v; } return { mx, mn, at: dm[Math.round((128000 - 119500) / 25)] }; })()`);
  check('dose map: ≈ 8 × delivered — inside a grating line ≈ 550–700, halo in the gaps well below', dose.at > 500 && dose.at < 720 && dose.mn > 20 && dose.mn < 200, JSON.stringify(dose));
  await page.screenshot(path.join(OUT, 'g5b-01-exposed.png'));
  await page.eval(`${F}._test.runStep()`);   // develop (the form moved on)
  await page.screenshot(path.join(OUT, 'g5b-02-developed.png'));
  // the PMMA preset leaves a 2 nm scum in the cleared lines: without a descum the Au would lift off with it
  const scum = await page.eval(`(() => { const e = ${F}.engine, s = e.state; return e.columnMaterials(0, Math.round((128000 - 119500) / 25)).filter(c => c.m === 8).reduce((a, c) => a + (c.y1 - c.y0), 0) * s.nmVert; })()`);
  check('developed line keeps the preset\'s 2 nm scum (the studio\'s teaching point: descum before metal)', scum === 2, `${scum} nm PMMA left in the line`);
  await setVal('fabStep', 'descum', 'change'); await setVal('fpDTime', 10);
  await page.eval(`${F}._test.runStep()`);
  await setVal('fabStep', 'deposit', 'change'); await setVal('fpMat', 'AU', 'change'); await setVal('fpThick', 30);
  await page.eval(`${F}._test.runStep()`);
  await setVal('fabStep', 'liftoff', 'change');
  await page.eval(`${F}._test.runStep()`);
  const flow = await page.eval(`${F}.state.flow.map(s => s.type + ':' + s.ok)`);
  check('six steps, all ok', flow.length === 6 && flow.every((f) => /:true$/.test(f)), flow.join(', '));
  const n = await auCount();
  check('lift-off leaves Au only in the four 3 µm grating lines (≈ 480 of 1760 columns)', n > 430 && n < 530, `${n} Au columns`);
  await page.screenshot(path.join(OUT, 'g5b-03-liftoff.png'));

  section('Undo / redo / edit by replay');
  await page.clickEl('#fabUndo'); await page.sleep(600);
  const n4 = await page.eval(`${F}.state.flow.length`);
  check('undo removes the last step (replayed)', n4 === 5 && (await auCount()) === 1760, `${n4} steps, Au everywhere again`);
  await page.clickEl('#fabRedo'); await page.sleep(600);
  check('redo restores it', (await page.eval(`${F}.state.flow.length`)) === 6 && (await auCount()) === n);
  await page.eval(`(() => { ${F}.state.flow[1].params.scale = 1; })()`);   // under-expose: edit the exposure step
  await page.eval(`${F}._test.replayAll(${F}.state.flow)`);
  const nLow = await auCount();
  check('editing the exposure to × 1 (under-exposed): nothing clears, lift-off takes all the Au', nLow === 0, `${nLow} Au columns`);

  section('3D block sample');
  await page.eval(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[0].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '3d', 'change');
  await setVal('fabBudget', '0', 'change');
  await page.eval(`window.confirm = () => true`);
  await page.clickEl('#fabBuild');
  const b3 = await page.eval(`({ W: ${F}.engine.state.W, D: ${F}.engine.state.D, nmLat: ${F}.engine.state.nmLat })`);
  check('3D: 12 × 8 µm area at the fast budget → 100 nm voxels, 120 × 80 slices', b3.nmLat === 100 && b3.W === 120 && b3.D === 80, JSON.stringify(b3));
  await setVal('fabStep', 'spinresist', 'change'); await setVal('fpPreset', 'PMMA', 'change');
  await page.eval(`${F}._test.runStep()`);
  await setVal('fpSource', 'layout', 'change'); await setVal('fpScale', 8);
  await page.eval(`${F}._test.runStep()`);
  await page.eval(`${F}._test.runStep()`);   // develop
  const ok3 = await page.eval(`${F}.state.flow.map(s => s.ok)`);
  check('3D: spin, layout exposure (80 dose maps), develop ran', ok3.length === 3 && ok3.every(Boolean));
  await page.clickEl('#fabView3D'); await page.sleep(300);
  check('3D view draws', (await nonWhite('#fabCanvas3d')) > 20000, await page.eval(`document.getElementById('fabViewInfo').textContent`));
  await page.screenshot(path.join(OUT, 'g5b-04-3d.png'));

  section('Persistence');
  await page.sleep(900);
  const saved = await page.eval(`(() => { const o = JSON.parse(localStorage.getItem('ebl-workbench-autosave-v1')); const p = JSON.parse(o.json); const r = p.fab && p.fab.flows ? (p.fab.flows.find(x => x.id === p.fab.active) || {}).recipe : p.fab; return { n: r && r.steps.length, sample: r && r.sample, ids: p.library.cells.TOP.shapes.filter(s => s.layer === '200/0').map(s => s.id) }; })()`);
  check('autosave carries the recipe (3 steps)', saved.n === 3, JSON.stringify(saved));
  await page.goto(pageUrl());
  await page.clickEl('#tabs button[data-tab="fab"]');
  await page.sleep(1500);
  const re = await page.eval(`(async () => { const S = ${F}.state; return { n: S.flow.length, ok: S.flow.every(s => s.ok), errors: S.flow.map(s => s.error).filter(Boolean), status: document.getElementById('fabStatus').textContent, src: S.sample && S.sample.areaName, smp: S.sample && { source: S.sample.source, W: S.sample.W, D: S.sample.D, grid: S.sample.grid }, fetch: S.sample && S.sample.grid ? await ${W}.app.exposure.request('raster', { grid: S.sample.grid, field: 'delivered' }).then(r => r.data.length).catch(e => 'ERR ' + e.message) : 'no grid' }; })()`);
  check('reload restores the sample and replays the recipe', re.n === 3 && re.ok && /Line end/.test(re.src || ''), JSON.stringify(re));
  check('no console errors during the run', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G5 browser') ? 1 : 0;
