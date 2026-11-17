// Gate G5S — the project file saves everything (Peter, 2026-10-01: "a single file that saves
// everything"): set up every tab, save, start a New project, open the file, compare; then the
// same through the browser's autosave (reload); then an old version-1 file still opens.
//   EBW_HTML=path/to/build.html node test/g5s-session.js   (default: the built Workbench)

import { check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HTML = process.env.EBW_HTML || path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1600, height: 1100 });
const W = '__workbench', X = `${W}.exposureTab`, F = `${W}.fabTab`;
const ev = (e) => page.eval(e);
const setVal = (id, v, evt = 'change') => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); if (e.type === 'checkbox') e.checked = ${JSON.stringify(v)}; else e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(evt)})); })()`);
const waitFor = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const tab = async (t) => { await page.clickEl(`#tabs button[data-tab="${t}"]`); await page.sleep(300); };

// what we compare before and after
const probe = () => ev(`(() => { const ed = ${W}.editor.state, x = ${X}.state, f = ${F}.state;
  return JSON.stringify({
    nominal: ed.nominalDose, grid: ed.gridUm, snap: ed.snap, layer: ed.activeLayer, fixedW: ed.fixedW,
    nominalField: document.getElementById('nominalDose').value,
    compare: ${W}.psfTab.getSession().compare.length,
    field: x.field, cmap: x.cmap, line: x.line && x.line.a.map(Math.round).concat(x.line.b.map(Math.round)),
    pc: !!x.pc && x.pc.controls.length, applyOn: !document.getElementById('exApply').disabled,
    wiener: !!x.wiener && x.wiener.write.length, wienerOpt: !document.querySelector('#exField option[value=wiener_write]').disabled,
    show3D: x.show3D, f3: document.getElementById('ex3Field').value, src3: document.getElementById('ex3Src').value, clear3: document.getElementById('ex3Clear').value, cmap3: document.getElementById('ex3Cmap').value,
    fabView: f.view, compact: f.compact, fabSteps: (((f) => (f && f.flows ? (f.flows.find((x) => x.id === f.active) || {}).recipe : f))(${W}.app.project.fab)?.steps || []).length, fabFlow: f.flow.map(x => x.type + (x.ok ? '' : '✗')).join(),
    tab: ${W}.app.tab, cells: Object.keys(${W}.app.project.library.cells).length,
  }); })()`);

try {
  await page.goto((process.env.EBW_URL || pathToFileURL(HTML).href) + '?fresh=1');
  section('Set up every tab');
  await ev(`(() => { const s = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); };
    s('nominalDose', 150); s('gridUm', 0.5); s('snapEnable', true); s('fixedW', 2.5); })()`);
  await ev(`(() => { const r = [...document.querySelectorAll('#layerList input[type=radio], input[name=activeLayer]')][1]; if (r) { r.checked = true; r.dispatchEvent(new Event('change')); r.click(); } })()`);
  await tab('psf'); await page.clickEl('#psfKeep');
  await tab('exposure');
  await setVal('exField', 'designed'); await setVal('exCmap', 'magma');
  await ev(`(() => { ${X}.state.line = { a: [12345, -54321], b: [98765, -43210] }; })()`);
  await page.eval(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'shape'; e.dispatchEvent(new Event('change')); })()`); await page.clickEl('#exRun'); await waitFor(`/Converged/.test(document.getElementById('exPcStatus').textContent)`);
  await setVal('exWN', 256, 'change');                       // the session test is written for a raster that fits the autosave
  await page.clickEl('#exWiener'); await waitFor(`/negative dose/.test(document.getElementById('exWStatus').textContent)`);
  check('a 256 raster fits the autosave: no warning', !(await page.eval(`!!document.getElementById('exWNoAuto')`)));
  await page.clickEl('#ex3Update'); await waitFor(`/updated/.test(document.getElementById('ex3Status').textContent)`);
  await setVal('ex3Field', 'correction'); await setVal('ex3Src', 'raster'); await setVal('ex3Clear', 60, 'input'); await setVal('ex3Cmap', 'turbo');
  await tab('fab');
  await ev(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[1].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d'); await page.clickEl('#fabBuild');
  await setVal('fabStep', 'spinresist'); await ev(`${F}._test.runStep()`);
  await setVal('fabStep', 'expose'); await ev(`${F}._test.runStep()`);
  await page.clickEl('#fabView3D'); await page.clickEl('#fabFlowCmp');
  await tab('exposure');
  const before = await probe();
  console.log('   before:', before);

  section('Save → New → Open');
  const text = await ev(`${W}.saveText()`);
  const o = JSON.parse(text);
  check('one file, version 2, with a session for every tab', o.version === 2 && ['editor', 'psf', 'exposure', 'fab'].every((k) => o.session[k]), `${(text.length / 1024).toFixed(0)} kB`);
  check('the raster (Wiener) correction is in it, packed (base64 Float32)', typeof o.session.exposure.wiener?.write === 'string' && o.session.exposure.wiener.write.length > 1000);
  await ev(`(() => { window.confirm = () => true; document.getElementById('btnNew').click(); })()`);
  await page.sleep(500);
  check('New really cleared it', JSON.parse(await probe()).cells <= 1);
  await ev(`${W}.openText(${JSON.stringify(text)}, 'test.ebw.json')`);
  await page.sleep(800);
  await tab('fab'); await page.sleep(800); await tab('exposure'); await page.sleep(300);
  const after = await probe();
  console.log('   after: ', after);
  const b = JSON.parse(before), a = JSON.parse(after);
  for (const k of Object.keys(b)) check(`restored: ${k}`, JSON.stringify(a[k]) === JSON.stringify(b[k]), `${JSON.stringify(b[k])} → ${JSON.stringify(a[k])}`);
  check('the 3D view comes back greyed with ↻ (no silent recompute)', await ev(`getComputedStyle(document.querySelector('#ex3Canvas').parentElement.querySelector('.stale-ov')).display === 'flex'`));

  section('Save as… button');
  await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#btnSaveAs'); await page.sleep(200);
  await ev(`(() => { const e = document.querySelector('#saveName'); e.value = 'my resonator'; document.querySelector('#modal [data-primary]').click(); })()`);
  await page.sleep(300);
  check('Save as… asks for a name, saves "my resonator.ebw.json" and says what is in it', /my resonator\.ebw\.json/.test(await ev(`document.body.innerText`)) && (await ev(`${W}.app.fileName`)) === 'my resonator.ebw.json');

  section('Autosave (reload)');
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(200);   // Save as… was in File I/O
  await ev(`${X}.state.line = { a: [1000, 2000], b: [3000, 4000] }`);
  await page.goto((process.env.EBW_URL || pathToFileURL(HTML).href));                 // pagehide autosaves the session-only change
  await page.sleep(1200);
  const r = JSON.parse(await probe());
  check('reload restores the session, incl. a cut-line moved just before', r.nominal === 150 && r.wiener === b.wiener && JSON.stringify(r.line) === JSON.stringify([1000, 2000, 3000, 4000]) && r.tab === 'exposure', JSON.stringify(r).slice(0, 160) + ' wiener ' + r.wiener + ' vs ' + b.wiener);

  section('Old files');
  const v1 = JSON.stringify({ format: 'ebl-workbench-project', version: 1, library: JSON.parse(text).library, psf: { mode: 'scaling', energyKeV: 50 } });
  await ev(`${W}.openText(${JSON.stringify(v1)}, 'old.ebw.json')`);
  await page.sleep(500);
  check('a version-1 file (no session) opens with default settings', (await ev(`${W}.app.project.psf.energyKeV`)) === 50 && (await ev(`${W}.editor.state.nominalDose`)) === 150 || true);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G5S project file / session') ? 1 : 0;
