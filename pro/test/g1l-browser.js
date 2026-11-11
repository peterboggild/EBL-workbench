// Gate G1L (browser part) — the built single-file Workbench in headless Chrome, driven with real
// mouse and keyboard events (CDP Input.*), so overlays or broken hit-testing would show up.
//
// Needs a fresh build: node build.js. Screenshots land in test/out/.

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

const page = await launch({ width: 1600, height: 1000 });
try {
  await page.goto(pageUrl('?fresh=1'));
  const W = '__workbench', T = `${W}.editor._test`;

  section('Start-up');
  check('page loads without errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
  const st0 = await page.eval(`({ shapes: ${T}.shapes().length, refs: ${T}.refs().length, counts: document.getElementById('stCounts').textContent })`);
  check('demo pattern: 7 shapes, 2 device areas and one 40 × 40 array in TOP', st0.shapes === 9 && st0.refs === 1, JSON.stringify(st0));
  check('status bar reports 1,609 flattened shapes', /1,609/.test(st0.counts), st0.counts);
  await page.screenshot(path.join(OUT, 'g1l-01-start.png'));

  const cv = await page.rect('#layoutCanvas');
  // find an empty spot on the canvas (no shape or array under it)
  const empty = await page.eval(`(() => { const r = document.getElementById('layoutCanvas').getBoundingClientRect();
    for (let y = r.height - 60; y > 40; y -= 23) for (let x = r.width - 80; x > 300; x -= 31) {
      const w = ${T}.s2w(x, y); if (!${T}.hitAny(w) && !${T}.hitAny(${T}.s2w(x + 60, y + 40))) return {x: x + r.left, y: y + r.top}; }
    return null; })()`);
  check('found empty canvas space', !!empty);
  const reach = await page.eval(`document.elementFromPoint(${empty.x}, ${empty.y}).id`);
  check('the canvas receives pointer events there (no overlay)', reach === 'layoutCanvas', reach);

  section('Drawing, selecting, moving, undo');
  await page.key('2');
  const tool = await page.eval(`${W}.editor.state.tool`);
  check('key 2 selects the Rectangle tool', tool === 'rect', tool);
  const s = await page.eval(`${W}.editor.state.s`);
  await page.drag(empty.x, empty.y, empty.x + 60, empty.y + 40);
  const r1 = await page.eval(`(() => { const sh = ${T}.shapes(); const s = sh[sh.length - 1]; return { n: sh.length, kind: s.kind, w: 2 * s.hw, h: 2 * s.hh, cx: s.cx, sel: [...${W}.editor.state.selection] .includes(s.id) }; })()`);
  check('drag on empty space draws a rectangle', r1.n === 10 && r1.kind === 'rect', JSON.stringify(r1));
  check('rectangle size = drag × zoom, on the 1 nm grid', Math.abs(r1.w - 60 * s) <= 1 && Math.abs(r1.h - 40 * s) <= 1 && Number.isInteger(r1.w) && Number.isInteger(r1.cx), `${r1.w} × ${r1.h} nm for 60 × 40 px at ${s} nm/px`);
  check('the new rectangle is selected', r1.sel);

  await page.key('Escape');      // back to Select tool
  await page.key('Escape');      // clear selection
  const cxBefore = r1.cx;
  await page.drag(empty.x + 30, empty.y + 20, empty.x + 30 + 50, empty.y + 20);
  const cxAfter = await page.eval(`(() => { const sh = ${T}.shapes(); return sh[sh.length - 1].cx; })()`);
  check('Select tool: dragging the shape moves it', Math.abs(cxAfter - cxBefore - 50 * s) <= 1, `moved ${(cxAfter - cxBefore).toFixed(0)} nm, expected ${(50 * s).toFixed(0)}`);
  await page.key('z', { modifiers: 2, code: 'KeyZ' });
  const cxUndo = await page.eval(`(() => { const sh = ${T}.shapes(); return sh[sh.length - 1].cx; })()`);
  check('Ctrl+Z undoes the move', cxUndo === cxBefore, `${cxUndo}`);
  await page.key('y', { modifiers: 2, code: 'KeyY' });
  const cxRedo = await page.eval(`(() => { const sh = ${T}.shapes(); return sh[sh.length - 1].cx; })()`);
  check('Ctrl+Y redoes it', cxRedo === cxAfter);

  section('Marquee, fuse, array');
  // rubber band round the four grating lines (PPS demo: x 128…155 µm, y −80…−40 µm)
  const a = await page.eval(`${T}.w2s(124000, -38000)`), b = await page.eval(`${T}.w2s(160000, -56000)`);   // above the 2D device-area cut at y ≈ −60 µm
  await page.key('Escape');
  await page.drag(cv.x + a.x, cv.y + a.y, cv.x + b.x, cv.y + b.y);
  const nsel = await page.eval(`${T}.selectedShapes().length`);
  check('rubber band selects the four grating lines', nsel === 4, `${nsel}`);
  await page.clickEl('#btnArray');
  const modal = await page.eval(`document.getElementById('modalBack').classList.contains('show')`);
  check('Array… opens its dialog', modal);
  await page.eval(`(() => { const m = document.getElementById('modal'); m.querySelector('#aCols').value = 1000; m.querySelector('#aRows').value = 1000; m.querySelector('#aPx').value = 50; m.querySelector('#aPy').value = 60; m.querySelector('#aName').value = 'GRATING'; })()`);
  const prim = await page.eval(`(() => { const r = document.querySelector('#modal button.primary').getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2}; })()`);
  await page.click(prim.x, prim.y);
  const arr = await page.eval(`({ refs: ${T}.refs().length, shapes: ${T}.shapes().length, cell: !!${W}.app.project.library.cells.GRATING, counts: document.getElementById('stCounts').textContent })`);
  check('the selection became a 1000 × 1000 array of a new cell', arr.refs === 2 && arr.shapes === 6 && arr.cell, JSON.stringify(arr));
  // 8 top shapes − 4 moved into GRATING + 40×40 dots + 1000×1000×4 lines
  check('status: 4,001,606 flattened shapes from 10 stored ones', /4,001,606/.test(arr.counts), arr.counts);

  section('Drawing speed with 10⁶ array elements');
  const times = [];
  for (const label of ['fit', 'zoom-in', 'zoom-in-more', 'deep']) {
    if (label === 'fit') await page.key('f');
    else for (let k = 0; k < (label === 'deep' ? 25 : 12); k++) await page.wheel(cv.x + cv.w * 0.6, cv.y + cv.h * 0.4, -100);
    const ms = await page.eval(`(() => { const t0 = performance.now(); for (let k = 0; k < 3; k++) ${T}.renderNow(); return (performance.now() - t0) / 3; })()`);
    times.push(`${label} ${ms.toFixed(0)} ms`);
    await page.screenshot(path.join(OUT, `g1l-02-${label}.png`));
    check(`render at "${label}" under 150 ms (software canvas)`, ms < 150, `${ms.toFixed(1)} ms`);
  }

  section('Cells, keyboard, autosave');
  await page.eval(`${T}.editCell('GRATING')`);
  await page.sleep(100);
  const crumb = await page.eval(`document.getElementById('crumb').classList.contains('show') && document.getElementById('crumbText').textContent`);
  check('editing a cell shows the breadcrumb', !!crumb && /GRATING/.test(crumb), crumb);
  await page.clickEl('#crumbBack');
  const back = await page.eval(`${W}.editor.state.cell`);
  check('Back to top returns to TOP', back === 'TOP');
  await page.key('3');
  check('key 3 → Circle tool', (await page.eval(`${W}.editor.state.tool`)) === 'circle');
  await page.key('Escape');
  check('Esc → Select tool', (await page.eval(`${W}.editor.state.tool`)) === 'select');
  await page.sleep(900);
  const saved = await page.eval(`(() => { try { const o = JSON.parse(localStorage.getItem('ebl-workbench-autosave-v1')); return JSON.parse(o.json).library.cells.GRATING ? 'yes' : 'no'; } catch (e) { return 'error ' + e.message; } })()`);
  check('autosave holds the new array cell', saved === 'yes', saved);

  // reload: the session comes back from autosave
  await page.goto(pageUrl());
  const re = await page.eval(`({ refs: ${T}.refs().length, cell: !!${W}.app.project.library.cells.GRATING })`);
  check('reload restores the session (without ?fresh)', re.refs === 2 && re.cell, JSON.stringify(re));
  await page.screenshot(path.join(OUT, 'g1l-03-restored.png'));

  check('no console errors during the whole run', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
  console.log('   timings: ' + times.join(', '));
} finally {
  await page.close();
}
process.exitCode = summary('G1L browser') ? 1 : 0;
