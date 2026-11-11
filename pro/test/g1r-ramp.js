// Gate G1R — dose-ramp arrays (Peter, 2026-10-01): ramp values, storage as one ref per dose step,
// the engine's dose (designed and delivered), explode, project round trip, editing; then the Array
// dialog, group selection and the ramp dialog in the built file.

import { pageUrl } from './lib.js';
import { check, relErr, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { rampValues, makeRampArray, updateRampArray, rampGroupRefs, rampLabel } from '../src/core/geom/ramp.js';
import { makeProject, projectToJSON, projectFromJSON } from '../src/core/project.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { explodeRef } from '../src/core/geom/library.js';
import { createEngine } from '../src/core/exposure/engine.js';

section('Ramp values');
{
  const lin = rampValues({ from: 100, to: 400, mode: 'lin' }, 4), log = rampValues({ from: 100, to: 400, mode: 'log' }, 3);
  check('linear 100 → 400 in 4 steps: 100, 200, 300, 400', lin.every((v, i) => Math.abs(v - [100, 200, 300, 400][i]) < 1e-9), lin.join(', '));
  check('logarithmic 100 → 400 in 3 steps: 100, 200, 400 (constant factor)', log.every((v, i) => Math.abs(v - [100, 200, 400][i]) < 1e-9), log.join(', '));
}

// a 2 × 0.5 µm line, arrayed 8 × 5 at 5 × 3 µm
const fresh = () => { const p = makeProject(); const s = makeRect(1000, 250, 1000, 250, 100); p.library.cells.TOP.shapes.push(s); return { p, id: s.id }; };

section('Storage: one array per dose step');
let P, refsX;
{
  const { p, id } = fresh();
  const out = makeRampArray(p.library, 'TOP', new Set([id]), { cols: 8, rows: 5, pitchX: 5000, pitchY: 3000, name: 'LINE', rampX: { from: 100, to: 800, mode: 'log', unit: 'abs' } });
  refsX = out.refs;
  check('x ramp → 8 refs, each one column of 5', refsX.length === 8 && refsX.every((r) => r.cols === 1 && r.rows === 5));
  check('… at the column positions, doses 100 → 800 doubling every 7/3 columns (log)', refsX.every((r, i) => r.x === i * 5000 && relErr(r.doseScale, Math.pow(8, i / 7)) < 1e-12), refsX.map((r) => r.doseScale.toFixed(3)).join(' '));
  check('labels in µC/cm²', rampLabel(refsX[0]) === '100 µC/cm²' && rampLabel(refsX[7]) === '800 µC/cm²', `${rampLabel(refsX[0])} … ${rampLabel(refsX[7])}`);
  P = p;
}
{
  const { p, id } = fresh();
  const out = makeRampArray(p.library, 'TOP', new Set([id]), { cols: 8, rows: 5, pitchX: 5000, pitchY: 3000, rampY: { from: 1, to: 2, mode: 'lin', unit: 'factor' } });
  const top = out.refs.reduce((a, r) => (r.y > a.y ? r : a)), bottom = out.refs.reduce((a, r) => (r.y < a.y ? r : a));
  check('y ramp → 5 refs, each one row of 8; the top row has "from", the bottom row "to"', out.refs.length === 5 && out.refs.every((r) => r.cols === 8 && r.rows === 1) && top.doseScale === 1 && bottom.doseScale === 2);
}
{
  const { p, id } = fresh();
  const out = makeRampArray(p.library, 'TOP', new Set([id]), { cols: 4, rows: 3, pitchX: 5000, pitchY: 3000, rampX: { from: 100, to: 400, mode: 'lin', unit: 'abs' }, rampY: { from: 1, to: 0.5, mode: 'lin', unit: 'factor' } });
  const at = (i, k) => out.refs.find((r) => r.ramp.i === i && r.ramp.k === k).doseScale;
  check('both axes → 12 single elements, multiplier = x dose / base × y factor', out.refs.length === 12 && relErr(at(3, 0), 4) < 1e-12 && relErr(at(3, 2), 2) < 1e-12 && relErr(at(0, 1), 0.75) < 1e-12);
  let threw = false;
  try { const f = fresh(); makeRampArray(f.p.library, 'TOP', new Set([f.id]), { cols: 2, rows: 2, pitchX: 5000, pitchY: 3000, rampX: { from: 100, to: 200, mode: 'lin', unit: 'abs' }, rampY: { from: 100, to: 200, mode: 'lin', unit: 'abs' } }); } catch { threw = true; }
  check('two absolute ramps are refused (they cannot both hold)', threw);
}

section('The engine sees the ramp');
{
  const eng = createEngine(P);
  const centres = refsX.map((r) => ({ x: r.x + 1000, y: r.y + 2 * 3000 + 250 }));   // middle row, line centre
  const grid = (c) => ({ x0: c.x - 50, y0: c.y - 50, dx: 100, nx: 1, ny: 1 });
  const des = centres.map((c) => eng.raster(grid(c), 'designed')[0]);
  check('designed dose at each column = its ramp dose (100 → 800)', des.every((v, i) => relErr(v, 100 * Math.pow(8, i / 7)) < 1e-6), des.map((v) => v.toFixed(0)).join(' '));
  const del = centres.map((c) => eng.raster(grid(c), 'delivered')[0]);
  check('delivered dose rises along the ramp', del.every((v, i) => i === 0 || v > del[i - 1]), del.map((v) => v.toFixed(1)).join(' '));
  // explode a copy: same designed doses, now on the shapes themselves
  const q = projectFromJSON(projectToJSON(P));
  for (const r of [...q.library.cells.TOP.refs]) explodeRef(q.library, 'TOP', r.id);
  const des2 = centres.map((c) => createEngine(q).raster(grid(c), 'designed')[0]);
  check('explode keeps every dose (the multiplier moves into the shapes)', des2.every((v, i) => relErr(v, des[i]) < 1e-9) && q.library.cells.TOP.refs.length === 0);
  const back = projectFromJSON(projectToJSON(P));
  const rb = back.library.cells.TOP.refs;
  check('project save/load keeps doseScale and the ramp settings', rb.length === 8 && rb.every((r, i) => r.doseScale === refsX[i].doseScale && r.ramp && r.ramp.group === refsX[0].ramp.group));
}

section('Editing a ramp');
{
  const lib = P.library, g = refsX[0].ramp.group;
  for (const r of rampGroupRefs(lib.cells.TOP, g)) { r.x += 7000; r.y -= 2000; }     // the user moved the group
  const refs = updateRampArray(lib, 'TOP', g, { cols: 8, rows: 5, pitchX: 5000, pitchY: 3000, rampY: { from: 200, to: 500, mode: 'lin', unit: 'abs' } });
  check('x ramp → y ramp: 5 row refs, at the moved position', refs.length === 5 && Math.min(...refs.map((r) => r.x)) === 7000 && Math.min(...refs.map((r) => r.y)) === -2000 && lib.cells.TOP.refs.length === 5);
  const plain = updateRampArray(lib, 'TOP', g, { cols: 8, rows: 5, pitchX: 5000, pitchY: 3000 });
  check('removing both ramps → one plain 8 × 5 array', plain.length === 1 && plain[0].cols === 8 && plain[0].rows === 5 && !plain[0].ramp && lib.cells.TOP.refs.length === 1);
}

// ------------------------------------------------------------------ browser
const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1600, height: 1100 });
const W = '__workbench';
try {
  await page.goto(pageUrl('?fresh=1'));
  section('Array dialog with a dose ramp (built file)');
  // select the demo's isolated line, open Array…
  // an empty layout with one 2 × 20 µm line (the demo's shapes would overlap the new array)
  const pick = await page.eval(`(() => { const ed = ${W}.editor, c = ${W}.app.project.library.cells.TOP; c.shapes.length = 0; c.refs.length = 0;
    c.shapes.push({ id: 'L1', kind: 'rect', cx: 1000, cy: 10000, hw: 1000, hh: 10000, rot: 0, dose: 100, layer: '1/0' });
    ed._test.changed('test'); ed.state.selection = new Set(['L1']); ed._test.renderNow(); return 'L1'; })()`);
  await page.eval(`document.getElementById('btnArray').disabled = false`);
  await page.clickEl('#btnArray'); await page.sleep(300);
  const set = (id, v) => page.eval(`(() => { const e = document.querySelector('#${id}'); if (e.type === 'checkbox') e.checked = ${v}; else e.value = '${v}'; e.dispatchEvent(new Event('input')); })()`);
  await set('aCols', 6); await set('aRows', 2); await set('aPx', 10); await set('aPy', 30);
  await set('aRxOn', true); await set('aRxFrom', 100); await set('aRxTo', 400);
  await page.eval(`document.querySelector('#aRxMode').value = 'log'`);
  check('the dialog offers dose ramps along x and y', await page.eval(`!!document.querySelector('#aRxOn') && !!document.querySelector('#aRyOn')`));
  await page.eval(`[...document.querySelectorAll('.modal button, dialog button, button')].find(b => b.textContent.trim() === 'Make array').click()`);
  await page.sleep(400);
  const refs = await page.eval(`${W}.app.project.library.cells.TOP.refs.filter(r => r.ramp).map(r => +r.doseScale.toFixed(4))`);
  check('Make array → 6 dose steps 100 → 400 µC/cm² (log)', refs.length === 6 && relErr(refs[5], 4) < 1e-3 && relErr(refs[1], Math.pow(4, 0.2)) < 1e-3, refs.join(' '));
  check('the whole ramp group is selected', (await page.eval(`${W}.editor.state.selection.size`)) === 6);
  const info = await page.eval(`document.getElementById('selGeom').textContent`);
  check('selection panel describes the ramp', /dose ramp/.test(info) && /6 dose steps/.test(info), info.slice(0, 120));
  // click one element of the ramp: the group is selected
  const c = await page.eval(`(() => { const ed = ${W}.editor; ed.state.selection.clear(); ed.fitView(); const r = ${W}.app.project.library.cells.TOP.refs.filter(r => r.ramp)[3]; const v = ed.getView(), cv = document.getElementById('layoutCanvas').getBoundingClientRect(); const sh = ${W}.app.project.library.cells[r.cell].shapes[0]; return { x: cv.left + (r.x + sh.cx - v.ox) / v.s, y: cv.top + (v.oy - (r.y + sh.cy)) / v.s }; })()`);
  await page.click(c.x, c.y); await page.sleep(200);
  check('clicking one step selects the whole ramp', (await page.eval(`${W}.editor.state.selection.size`)) === 6);
  await page.clickEl('#btnEditGeom'); await page.sleep(300);
  check('Properties opens the dose-ramp dialog', await page.eval(`/Dose-ramp array/.test(document.body.innerText)`));
  await page.eval(`(() => { const x = document.querySelector('#aRxOn'); x.checked = false; const y = document.querySelector('#aRyOn'); y.checked = true; document.querySelector('#aRyFrom').value = '1'; document.querySelector('#aRyTo').value = '3'; document.querySelector('#aRyUnit').value = 'factor'; })()`);
  await page.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Apply').click()`);
  await page.sleep(300);
  const rows = await page.eval(`${W}.app.project.library.cells.TOP.refs.filter(r => r.ramp).map(r => r.cols + 'x' + r.rows + '@' + r.doseScale)`);
  check('Apply rebuilds it as a y ramp: 2 rows of 6, ×1 and ×3', rows.length === 2 && rows.every((t) => t.startsWith('6x1')), rows.join(' '));
  await page.screenshot(path.join(path.dirname(fileURLToPath(import.meta.url)), 'out', 'g1r-ramp.png'));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} finally {
  await page.close();
}
process.exitCode = summary('G1R dose-ramp arrays') ? 1 : 0;
