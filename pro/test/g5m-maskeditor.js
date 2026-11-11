// Gate G5M (2026-10-02) — the mask editor in Fab Studio's exposure step (free sample). Real
// pointer events on the canvas: rectangles snap to the grid, the grid steps 1-2-5 with ▲▼,
// circles and polygons draw, undo and right-click delete work, and the exposure the step runs
// puts each shape's own dose where the shape is (rect 300, polygon 500, nothing elsewhere).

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
const F = '__workbench.fabTab';
const setVal = (id, v, ev = 'input') => page.eval(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(ev)})); })()`);
const shapes = () => page.eval(`${F}._test.readParams('expose').maskShapes`);
try {
  await page.goto(pageUrl('?fresh=1'));
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(300);

  section('Free sample, resist, the editor');
  await setVal('fabSource', 'free', 'change');
  await page.clickEl('#fabBuild'); await page.sleep(200);
  await setVal('fabStep', 'spinresist', 'change'); await setVal('fpPreset', 'PMMA', 'change');
  await page.clickEl('#fabRun'); await page.sleep(200);
  check('form moved on to Expose', (await page.eval(`document.getElementById('fabStep').value`)) === 'expose');
  const opts = await page.eval(`[...document.getElementById('fpSource').options].map(o => o.value)`);
  check('the exposure offers "shapes drawn here"', opts.includes('custom'), opts.join(', '));
  await setVal('fpSource', 'custom', 'change'); await page.sleep(250);
  const vis = await page.eval(`(() => { const c = document.querySelector('#fpMaskHost .me-canvas'); const r = c && c.getBoundingClientRect(); return { shown: document.getElementById('fpMaskRow').style.display !== 'none', w: r ? r.width : 0, h: r ? r.height : 0, pattern: document.getElementById('fpPatternRow').style.display }; })()`);
  check('editor shown with the write field\'s aspect (1500 × 1000 nm)', vis.shown && vis.w > 200 && Math.abs(vis.w / vis.h - 1.5) < 0.03 && vis.pattern === 'none', JSON.stringify(vis));

  const R = await page.rect('#fpMaskHost .me-canvas');
  const px = (x, y) => [R.x + (x / 1500) * R.w, R.y + (y / 1000) * R.h];
  const dragNm = async (a, b, opts) => { const [x0, y0] = px(...a), [x1, y1] = px(...b); await page.drag(x0, y0, x1, y1, opts); };
  const clickNm = async (p, opts) => { const [x, y] = px(...p); await page.click(x, y, opts); };

  section('Drawing on the grid');
  await dragNm([352, 303], [548, 697]);
  let sh = await shapes();
  check('a rectangle drawn off-grid lands on the 50 nm grid', sh.length === 1 && sh[0].type === 'rect' && sh[0].xNm === 350 && sh[0].yNm === 300 && sh[0].wNm === 200 && sh[0].hNm === 400, JSON.stringify(sh[0]));
  await page.clickEl('#fpMaskHost .me-gup');
  const g1 = await page.eval(`document.querySelector('#fpMaskHost .me-grid').value`);
  await page.clickEl('#fpMaskHost .me-gdn'); await page.clickEl('#fpMaskHost .me-gdn');
  const g2 = await page.eval(`document.querySelector('#fpMaskHost .me-grid').value`);
  check('grid ▲ 50 → 100, ▼▼ 100 → 50 → 20', g1 === '100' && g2 === '20', `${g1}, ${g2}`);
  await page.clickEl('#fpMaskHost [data-tool="circle"]');
  await dragNm([802, 402], [898, 602]);
  sh = await shapes();
  check('a circle lands on the 20 nm grid', sh.length === 2 && sh[1].type === 'circle' && sh[1].xNm === 800 && sh[1].yNm === 400 && sh[1].wNm === 100 && sh[1].hNm === 200, JSON.stringify(sh[1]));
  await page.eval(`(() => { const e = document.querySelector('#fpMaskHost .me-dose'); e.value = '500'; e.dispatchEvent(new Event('input')); })()`);
  await page.clickEl('#fpMaskHost [data-tool="poly"]');
  const tri = [[1000, 300], [1200, 300], [1100, 600]];
  for (const p of tri) await clickNm(p);
  await clickNm(tri[0]);                                   // click the first corner: closes it
  sh = await shapes();
  check('a polygon closes on its first corner, with its corners on the grid and its own dose', sh.length === 3 && sh[2].type === 'poly' && sh[2].pts.length === 3 && JSON.stringify(sh[2].pts) === JSON.stringify(tri) && sh[2].dose === 500, JSON.stringify(sh[2]));
  await page.key('z', { modifiers: 2, keyCode: 90 });    // Ctrl+Z only acts with the pointer over the editor; it is
  sh = await shapes();
  check('Ctrl+Z over the editor undoes the last shape', sh.length === 2, `${sh.length} shapes`);
  for (const p of tri) await clickNm(p);
  await clickNm(tri[0]);
  await clickNm([850, 500], { button: 'right' });
  sh = await shapes();
  check('right-click deletes the shape under the pointer (the circle)', sh.length === 2 && sh.map((s) => s.type).join() === 'rect,poly', sh.map((s) => s.type).join());
  await page.screenshot(path.join(OUT, 'g5m-01-editor.png'));

  section('The exposure uses the drawn shapes');
  await page.clickEl('#fabRun'); await page.sleep(300);
  const flow = await page.eval(`${F}.state.flow.map(s => s.type + ':' + (s.params.maskShapes ? s.params.maskShapes.length : '-'))`);
  check('the step stores its shapes', flow.length === 2 && flow[1] === 'expose:2', flow.join(' '));
  const head = await page.eval(`document.getElementById('fabFlow')?.textContent || ''`);
  const card = head.slice(head.indexOf('Expose (EBL)'));
  check('the flow card says "2 drawn shapes" and their dose range', /2 drawn shapes\s*300–500 µC\/cm²/.test(card), card.slice(0, 80));
  // sample coordinates: write field 1500 × 1000, sample 1000 × 500 centred -> offset (250, 250)
  const dose = await page.eval(`(() => { const s = ${F}.engine.state, rs = s.resistStates[0], z = Math.floor(210 / (s.sampleDepthNm / s.D)); const at = (xNm) => rs.doseMaps[z][Math.floor(xNm / s.nmLat)]; return { rect: at(210), poly: at(850), gap: at(510), lat: s.nmLat, D: s.D }; })()`);
  check('inside the rectangle the resist got 300, inside the polygon 500, between them nothing', dose.rect === 300 && dose.poly === 500 && dose.gap === 0, JSON.stringify(dose));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) { check('run', false, e.message); }
finally { await page.close(); }
process.exitCode = summary('G5M mask editor') ? 1 : 0;
