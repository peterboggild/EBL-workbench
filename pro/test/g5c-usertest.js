// Gate G5c — regressions for the bugs found by the synthetic-user test (2026-10-01, see
// test/usertest/REPORT.html): A1/N1 2D cut with fine voxels, N4 version bump by Fab, A13/N9
// Rebuild & replay, A14 cropped 3D block centred, N5 stale dose preview, N6 Apply refresh,
// N3 negligible PSF terms, A5 device-area tool, N10 CSAR in the Monte Carlo.

import { pageUrl } from './lib.js';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeAnalyticPSF } from '../src/core/psf/analytic.js';
import { splitPSF } from '../src/core/psf/split.js';
import { sampleFor } from '../src/core/fab/device.js';
import { materialData } from '../src/core/mc/materials.js';
import { createTransport } from '../src/core/mc/transport.js';

section('Node: PSF split and raster with a negligible mid-range term (N3)');
{
  const base = { alpha: 8, beta: 31000, eta: 0.47, model: 'gauss-exp' };
  const tiny = splitPSF(makeAnalyticPSF({ ...base, gamma: 89, nu: 0.0015 }));
  const real = splitPSF(makeAnalyticPSF({ ...base, gamma: 89, nu: 0.2 }));
  check('ν ≈ 0 exponential (γ 89 nm) no longer widens the exact short range', tiny.rMaxSR === 400, `${tiny.rMaxSR} nm`);
  check('a real exponential (ν 0.2) still sets it (8γ)', Math.abs(real.rMaxSR - 2 * 8 * 89) < 1e-9, `${real.rMaxSR} nm`);
}
section('Node: cropped 3D block is centred on the device area (A14)');
{
  const area = { bb: { x1: 0, y1: 0, x2: 300, y2: 1000 } };
  const smp = sampleFor(area, '3d', 90000, 1.5);
  const cy = smp.grid.y0 + (smp.D * smp.grid.dx) / 2;
  check('150 slices of 1.5 nm, centred on y = 500 nm', smp.cropped && smp.D === 150 && Math.abs(cy - 500) < 1e-9, `D ${smp.D}, centre ${cy}`);
}
section('Node: CSAR 62 in the Monte Carlo (N10/A20)');
{
  const m = materialData('CSAR');
  check('CSAR 62: C13H15ClO2, Bragg I between PMMA (74 eV) and 100 eV', m.I > 74 && m.I < 100 && m.atoms.some((a) => a.Z === 17), `I = ${m.I.toFixed(1)} eV, ρ ${m.rho}`);
  const t = createTransport({ E0: 50, layers: [{ mat: 'CSAR', thickness: 100 }, { mat: 'SiO2', thickness: 300 }, { mat: 'Si', thickness: Infinity }], beamA: 8 });
  const b = t.runBatch(400, 1, 0);
  const dep = b.tally.reduce((a, v) => a + v, 0) / b.n;
  check('transport runs on CSAR/SiO₂/Si; resist energy per electron is plausible (0.05–1 keV at 50 keV)', dep > 0.05 && dep < 1, `${dep.toFixed(3)} keV`);
}

section('Node: correction of touching and crossing shapes (E1, A4)');
{
  const { makeProject } = await import('../src/core/project.js');
  const { makeRect } = await import('../src/core/geom/shapes.js');
  const { correctPerShape } = await import('../src/core/pec/pershape.js');
  const p = makeProject(), sh = p.library.cells.TOP.shapes;
  const mk = (id, ...a) => { const r = makeRect(...a); r.id = id; sh.push(r); return r; };
  mk('EL', 0, 800, 4000, 500, 100); mk('ELB', 0, -800, 4000, 500, 100); mk('LEAD', 0, 6300, 1000, 5000, 100);
  mk('ARM1', -30000, 0, 10000, 1000, 100); mk('ARM2', -30000, 0, 1000, 10000, 100);
  const c = Object.fromEntries(correctPerShape(p).controls.map((x) => [x.id, x]));
  check('an electrode with a lead joining it gets the same dose as its free mirror image (was ×0.13)', Math.abs(c.EL.write - c.ELB.write) / c.ELB.write < 0.02 && c.EL.touching && !c.ELB.touching, `×${(c.EL.write / 100).toFixed(2)} vs ×${(c.ELB.write / 100).toFixed(2)}`);
  check('the arms of an unfused cross get > 1, like isolated lines (was ×0.47), and are flagged', c.ARM1.write > 120 && c.ARM2.write > 120 && c.ARM1.touching && c.ARM2.touching, `×${(c.ARM1.write / 100).toFixed(2)}, ×${(c.ARM2.write / 100).toFixed(2)}`);
}

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1600, height: 1250 });
const W = '__workbench', F = `${W}.fabTab`;
const setVal = (id, v, ev = 'input') => page.eval(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(ev)})); })()`);
const waitFor = async (expr, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.eval(`!!(${expr})`)) return true; await page.sleep(150); } return false; };

try {
  await page.goto(pageUrl('?fresh=1'));

  section('Device-area tool over an exposed shape (A5)');
  const pick = await page.eval(`(() => { const ed = ${W}.editor; const v = ed.getView(); const sh = ${W}.app.project.library.cells.TOP.shapes.find(s => s.kind === 'rect' && s.layer !== '200/0' && s.hw > 2000); const r = document.getElementById('layoutCanvas').getBoundingClientRect(); return { id: sh.id, cx: sh.cx, cy: sh.cy, x: r.left + (sh.cx - v.ox) / v.s, y: r.top + (v.oy - sh.cy) / v.s, s: v.s }; })()`);
  await page.clickEl('#toolDevice');
  const nDev0 = await page.eval(`${W}.app.project.library.cells.TOP.shapes.filter(s => s.layer === '200/0').length`);
  await page.drag(pick.x - 20, pick.y - 10, pick.x + 30, pick.y + 15);
  const after = await page.eval(`(() => { const sh = ${W}.app.project.library.cells.TOP.shapes; const s = sh.find(s => s.id === ${JSON.stringify(pick.id)}); return { cx: s.cx, cy: s.cy, dev: sh.filter(s => s.layer === '200/0').length }; })()`);
  check('the exposed shape under the drag stays put and a device area is drawn', after.cx === pick.cx && after.cy === pick.cy && after.dev === nDev0 + 1, JSON.stringify(after));
  await page.key('z', { modifiers: 2, code: 'KeyZ' });

  section('Fab Studio: 2D cut with 6 nm voxels, layout exposure (A1/N1), no version bump (N4)');
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(300);
  await page.eval(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[0].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d', 'change');
  await setVal('fabNmLat', 6);
  await page.clickEl('#fabBuild');
  const smp = await page.eval(`({ W: ${F}.engine.state.W, D: ${F}.engine.state.D, nm: ${F}.engine.state.nmLat })`);
  check('2D cut at 6 nm is built with exactly one slice', smp.D === 1 && smp.nm === 6, JSON.stringify(smp));
  await setVal('fabStep', 'spinresist', 'change'); await setVal('fpPreset', 'CSAR', 'change');
  const v0 = await page.eval(`${W}.app.version`);
  await page.eval(`${F}._test.runStep()`);
  check('a Fab step does not bump the project version (no spurious "layout changed")', (await page.eval(`${W}.app.version`)) === v0);
  await setVal('fabStep', 'expose', 'change'); await setVal('fpSource', 'layout', 'change'); await setVal('fpScale', 6);
  await page.eval(`${F}._test.runStep()`);
  const st = await page.eval(`document.getElementById('fabStatus').textContent`);
  check('exposure with the layout dose runs on the fine 2D cut', /layout dose/.test(st) && (await page.eval(`${F}.state.flow.length`)) === 2, st);
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(400);
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(300);
  check('visiting the Exposure tab does not mark the flow stale', !/changed since/.test(await page.eval(`document.getElementById('fabStatus').textContent`)));

  section('Rebuild & replay applies a new voxel size and keeps the flow (A13/N9)');
  await setVal('fabNmLat', 12);
  await page.clickEl('#fabReplay');
  await waitFor(`/Replayed/.test(document.getElementById('fabStatus').textContent)`, 30000);
  const rb = await page.eval(`({ nm: ${F}.engine.state.nmLat, n: ${F}.state.flow.length, ok: ${F}.state.flow.every(s => s.ok) })`);
  check('rebuilt at 12 nm, both steps replayed ok', rb.nm === 12 && rb.n === 2 && rb.ok, JSON.stringify(rb));

  section('Dose preview follows the sample (N5)');
  await setVal('fabStep', 'expose', 'change'); await setVal('fpSource', 'layout', 'change');
  await waitFor(`${F}.state.pendingMaps`, 20000);
  await page.eval(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[1].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabNmLat', '');
  page.eval(`window.confirm = () => true`);
  await page.clickEl('#fabBuild');
  await waitFor(`${F}.state.pendingMaps && ${F}.state.pendingMaps[0].length === ${F}.engine.state.W`, 20000);
  const pm = await page.eval(`({ len: ${F}.state.pendingMaps?.[0]?.length, W: ${F}.engine.state.W })`);
  check('after switching the device area and rebuilding, the preview has the new sample width', pm.len === pm.W, JSON.stringify(pm));

  section('Apply refreshes the Exposure tab (N6)');
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(300);
  await page.eval(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'shape'; e.dispatchEvent(new Event('change')); })()`); await page.clickEl('#exRun');
  await waitFor(`/Converged/.test(document.getElementById('exPcStatus').textContent)`, 60000);
  await page.eval(`${W}.exposureTab.state.prof = null`);
  await page.clickEl('#exApply');
  check('profile recomputed with the uncorrected reference, without leaving the tab', await waitFor(`${W}.exposureTab.state.prof && ${W}.exposureTab.state.prof.uncorrected`, 20000));
  check('status says the doses were applied', /^Applied to \d+ shapes/.test(await page.eval(`document.getElementById('exPcStatus').textContent`)));

  section('Explorer test fixes (E2–E5)');
  await page.clickEl('#tabs button[data-tab="layout"]'); await page.sleep(300);
  // E4 + E5: a device area over an exposed shape; Device-area tool picks it; a click with snap on does not move it
  const geo = await page.eval(`(() => { const ed = ${W}.editor, c = ${W}.app.project.library.cells.TOP; c.shapes.length = 0; c.refs.length = 0;
    c.shapes.push({ id: 'BIG', kind: 'rect', cx: 0, cy: 0, hw: 5000, hh: 5000, rot: 0, dose: 100, layer: '1/0' });
    c.shapes.push({ id: 'DEV', kind: 'rect', cx: 300, cy: 500, hw: 2000, hh: 1000, rot: 0, dose: 0, layer: '200/0' });
    ed.state.snap = true; document.getElementById('snapEnable').checked = true; ed._test.changed('t'); ed.setView({ s: 25, ox: -8000, oy: 8000 }); ed._test.renderNow();
    const v = ed.getView(), r = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: r.left + (300 - v.ox) / v.s, y: r.top + (v.oy - 500) / v.s }; })()`);
  await page.clickEl('#toolDevice');
  await page.click(geo.x, geo.y); await page.sleep(200);
  const dv = await page.eval(`(() => { const d = ${W}.app.project.library.cells.TOP.shapes.find(s => s.id === 'DEV'); return { sel: [...${W}.editor.state.selection].join(), cx: d.cx, cy: d.cy, n: ${W}.app.project.library.cells.TOP.shapes.length }; })()`);
  check('Device-area tool: a click inside a device area over a shape selects the device area (E5)', dv.sel === 'DEV' && dv.n === 2, JSON.stringify(dv));
  check('… and with snap on, the click does not move it (E4)', dv.cx === 300 && dv.cy === 500);
  await page.clickEl('#toolSelect');
  await page.click(geo.x, geo.y); await page.sleep(150);
  const s1 = await page.eval(`[...${W}.editor.state.selection].join()`);
  await page.click(geo.x, geo.y); await page.sleep(150);
  const s2 = await page.eval(`[...${W}.editor.state.selection].join()`);
  check('Select tool: first click picks the shape, a second click at the same spot the device area under… on top of it', s1 === 'BIG' && s2 === 'DEV', `${s1} → ${s2}`);
  // E2: a negative dose in the selection panel becomes 0
  await page.click(geo.x, geo.y); await page.sleep(150);   // back to BIG
  await page.eval(`(() => { const e = document.getElementById('selDose'); e.focus(); e.value = '-50'; e.dispatchEvent(new Event('input')); })()`);
  check('a negative dose is set to 0 (E2)', (await page.eval(`${W}.app.project.library.cells.TOP.shapes.find(s => s.id === 'BIG').dose`)) === 0);
  // E3: an absurd substrate is refused with a message, not an out-of-memory crash
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(300);
  await setVal('fabSi', 1000000);
  page.eval(`window.confirm = () => true`);
  await page.clickEl('#fabBuild'); await page.sleep(300);
  check('Si = 1 000 000 nm is refused with an explanation (E3)', /voxel rows tall/.test(await page.eval(`document.getElementById('fabBuildInfo').textContent`)));
  await setVal('fabSi', -100); await page.clickEl('#fabBuild'); await page.sleep(300);
  check('a negative Si thickness becomes the minimum, shown in the field (E3)', (await page.eval(`document.getElementById('fabSi').value`)) === '20');

  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G5c user-test regressions') ? 1 : 0;
