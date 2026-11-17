// Browser gate: the built page with real mouse input (CDP, the EBL Workbench driver).
//   node test/browser.mjs
// Strict file:// origin (no --allow-file-access-from-files), as a student opens it.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../../../test/cdp.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const page = pathToFileURL(path.join(here, '..', '..', '..', '..', '..', 'Graphene FET', 'Graphene FET.html')).href;
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const p = await launch({ width: 1600, height: 950, strict: true });
let errors = [];
try {
  errors = p.consoleErrors;
  await p.goto(page + '?example=two');
  await sleep(2500);
  check('the example device loads and passes its checks', await p.eval('window.__gfet.app.dev?.ok === true'));
  // place S with the Place button and a click on electrode E1
  const btn = await p.rect('[data-place="S"]');
  await p.click(btn.cx, btn.cy); await sleep(150);
  check('Place S arms the placing mode', await p.eval(`document.querySelector('[data-place="S"]').classList.contains('on')`));
  const target = await p.eval(`(() => { const a = window.__gfet.app, d = a.dev, e = d.electrodes[0], c = document.getElementById('viewCanvas'), r = c.getBoundingClientRect();
    // the electrode's centre in page pixels: find it by scanning the canvas through elementFromPoint-free geometry the view exposes on hover
    return { r: { x: r.left, y: r.top, w: r.width, h: r.height }, cx: (e.bb[0] + e.bb[2] + 1) / 2 * d.h, cz: (e.bb[1] + e.bb[3] + 1) / 2 * d.h, W: d.W * d.h, D: d.D * d.h }; })()`);
  // scan along the canvas middle row with mousemove until the hover readout names E1
  let hit = null;
  for (let fx = 0.2; fx < 0.8 && !hit; fx += 0.01) {
    const x = target.r.x + fx * target.r.w, y = target.r.y + 0.5 * target.r.h;
    await p.mouse('mouseMoved', x, y); await sleep(15);
    const info = await p.eval(`document.getElementById('viewInfo').textContent`);
    if (/E1/.test(info)) hit = { x, y };
  }
  check('hovering the device names the electrode under the mouse', !!hit);
  if (hit) {
    const top = await p.eval(`(() => { const e = document.elementFromPoint(${hit.x}, ${hit.y}); return e && e.id; })()`);
    check('nothing covers the device canvas', top === 'viewCanvas', top);
    await p.click(hit.x, hit.y); await sleep(200);
    check('a click on E1 puts S there', await p.eval('window.__gfet.app.probes.S?.e === 0'));
  }
  // suggested wiring, then a fast run
  await p.clickEl('#btnAutoWire'); await sleep(200);
  check('suggested wiring places all four needles', await p.eval(`['S','D','V1','V2'].every((k) => window.__gfet.app.probes[k]?.e >= 0)`));
  await p.eval(`document.getElementById('swStep').value = 2; document.getElementById('swN').value = 1; document.getElementById('swHold').value = 0; document.getElementById('speed').value = '0'; document.getElementById('swStep').dispatchEvent(new Event('input'))`);
  await p.clickEl('#btnRun');
  for (let k = 0; k < 120 && await p.eval('!!window.__gfet.app.job'); k++) await sleep(250);
  const n = await p.eval('window.__gfet.app.runs[0]?.pts.length || 0');
  check('a run completes and records the loop', n === 61, `${n} points`);
  for (const v of ['phi', 'j', 'n', '3d', 'top']) { await p.clickEl(`#viewSeg [data-v="${v}"]`); await sleep(150); }
  check('every view opens', await p.eval(`document.querySelector('#viewSeg .on').dataset.v === 'top'`));
  await p.clickEl('#btnReveal'); await sleep(150);
  check('Reveal shows the chip parameters after a run', await p.eval(`!document.querySelector('#hiddenCard td.v.locked')`));
  check('the readout shows the field in the dielectric and the gate current', await p.eval(`/E in SiO₂/.test(document.getElementById('readout').textContent) && /I_G/.test(document.getElementById('readout').textContent)`));
  check('the device panel lists the breakdown field', await p.eval(`/E_bd SiO₂/.test(document.getElementById('devInfo').textContent)`));
  await p.clickEl('#btnClearPlot'); await sleep(150);
  check('Clear empties the graph and offers Undo', await p.eval(`window.__gfet.app.runs.length === 0 && !document.getElementById('tcMsg').hidden && /Undo/.test(document.getElementById('btnClearPlot').textContent) && /Undo/.test(document.getElementById('btnClearRuns').textContent)`));
  await p.clickEl('#btnClearPlot'); await sleep(150);
  check('… and Undo brings the runs back', await p.eval(`window.__gfet.app.runs.length === 1 && window.__gfet.app.runs[0].pts.length === 61 && document.getElementById('tcMsg').hidden && document.getElementById('btnClearPlot').textContent === 'Clear'`));
  // the maps of a picked point: solved again, the same as the live maps for the last reading
  const same = JSON.parse(await p.eval(`(() => { const G = window.__gfet, A = G.app, live = new Float64Array(A.S.fem.x), run = A.runs[0];
    G.pick({ run, i: run.pts.length - 1 });
    const x = A.pick.map.fem.x; let d = 0, top = 0; for (let k = 0; k < x.length; k++) { d = Math.max(d, Math.abs(x[k] - live[k])); top = Math.max(top, Math.abs(live[k])); }
    let moved = 0; for (let k = 0; k < x.length; k++) moved = Math.max(moved, Math.abs(A.S.fem.x[k] - live[k]));
    return JSON.stringify({ d, top, moved }); })()`));
  check('a picked point\'s maps, solved again, match the live maps of that reading', same.d < 1e-4 * same.top, JSON.stringify(same));
  check('… and solving them leaves the live solution untouched', same.moved === 0);
  await p.eval(`window.__gfet.unpick(); window.__gfet.setViewMode('top')`);
  const at = JSON.parse(await p.eval(`JSON.stringify(window.__gfet.locatePoint(window.__gfet.app.runs[0], 15))`));
  await p.mouse('mouseMoved', at.x, at.y, { buttons: 0 }); await p.mouse('mousePressed', at.x, at.y); await p.mouse('mouseReleased', at.x, at.y); await sleep(200);
  check('a click on the curve shows that point\'s potential map', await p.eval(`window.__gfet.app.pick?.i === 15 && document.querySelector('#viewSeg .on').dataset.v === 'phi' && /point 16 of 61/.test(document.getElementById('viewInfo').textContent) && !document.getElementById('btnLive').hidden`), await p.eval(`document.getElementById('viewInfo').textContent`));
  await p.clickEl('#viewSeg [data-v="j"]'); await sleep(150);
  check('… and its current map', await p.eval(`/point 16 of 61/.test(document.getElementById('viewInfo').textContent)`));
  const differ = await p.eval(`(() => { const G = window.__gfet, run = G.app.runs[0], a = G.app.pick.map.sheet.sig.slice(); G.pick({ run, i: 0 }); const b = G.app.pick.map.sheet.sig; let d = 0; for (let k = 0; k < a.length; k++) d = Math.max(d, Math.abs(a[k] - b[k])); return d > 0; })()`);
  check('another point gives other maps', differ);
  await p.clickEl('#btnLive'); await sleep(150);
  check('● Live goes back to the latest reading', await p.eval(`!window.__gfet.app.pick && document.getElementById('btnLive').hidden && !/point/.test(document.getElementById('viewInfo').textContent)`));
  await p.clickEl('#viewSeg [data-v="top"]');

  // a chip that breaks hard (code DDDD breaks at ≈ 90 V): sweep past it
  await p.eval(`window.__gfet.newChip('DDDD')`); await sleep(200);
  await p.eval(`document.getElementById('swStart').value = 0; document.getElementById('swStop').value = 100; document.getElementById('swStep').value = 5; document.getElementById('swStep').dispatchEvent(new Event('input'))`);
  await p.clickEl('#btnRun');
  for (let k = 0; k < 80 && await p.eval('!!window.__gfet.app.job'); k++) await sleep(250);
  check('past breakdown: the chip is dead and says so', await p.eval(`window.__gfet.app.S.bd.state === 'hard' && /hard breakdown/.test(document.getElementById('chipState').textContent)`));
  check('… a dialog explains it and offers to rebuild the sample', await p.eval(`document.getElementById('modalBack').classList.contains('show') && !!document.getElementById('mNew')`));
  await p.clickEl('#mNew'); await sleep(600);
  check('Rebuild sample: a fresh chip with an intact dielectric', await p.eval(`window.__gfet.app.S.bd.state === 'intact' && window.__gfet.app.chipCode !== 'DDDD' && /intact/.test(document.getElementById('chipState').textContent)`));
  // a chip that breaks soft (AAAA, ≈ 97 V): one reading just past it
  await p.eval(`window.__gfet.newChip('AAAA')`); await sleep(200);
  await p.eval(`document.getElementById('oneVg').value = 98`); await p.clickEl('#btnOne'); await sleep(300);
  check('soft breakdown: a leaking chip with a gate current', await p.eval(`window.__gfet.app.S.bd.state === 'soft' && Math.abs(window.__gfet.app.last.IG) > 1e-10`));
  await p.eval(`document.getElementById('oneVg').value = 0`); await p.clickEl('#btnRun'); await sleep(300);
  check('a run on a leaking chip asks first (rebuild or measure anyway)', await p.eval(`!!document.getElementById('mAnyway') && !window.__gfet.app.job`));
  await p.clickEl('#mRebuild'); await sleep(600);
  check('… and rebuilding gives an intact chip', await p.eval(`window.__gfet.app.S.bd.state === 'intact'`));
  await p.eval(`document.getElementById("physCol").scrollTop = 1e5`); await sleep(100);
  await p.screenshot(path.join(os.tmpdir(), 'gfet-browser.png'));
} finally {
  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await p.close();
}
console.log(`\nGraphene FET browser: ${pass} passed, ${fail} failed — ${fail ? 'FAILURES' : 'ALL CLEAR'}`);
process.exit(fail ? 1 : 0);
