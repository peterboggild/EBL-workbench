// Gate G16 — Pattern Studio layers (2026-11-17): a selected shape keeps its layer's colour (the
// selection is the blue outline and the handles), and a layer can be locked with the padlock in the
// layer list: its shapes stay visible but cannot be picked, selected, drawn on or deleted with the rest.
import { pageUrl, check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1500, height: 900, strict: true });
const ev = (e) => page.eval(e);
const shapes = `Object.values(__workbench.app.project.library.cells)[0].shapes`;
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`window.confirm = () => true; document.getElementById('btnNew').click()`); await page.sleep(500);
  const cv = await page.rect('#canvasWrap canvas');
  const draw = async (x0, y0, x1, y1) => { await page.clickEl('#toolRect'); await page.drag(cv.x + x0, cv.y + y0, cv.x + x1, cv.y + y1); await page.sleep(200); };
  // the colour in the middle of the canvas at (x, y) CSS pixels: [r, g, b]
  const pixel = async (x, y) => JSON.parse(await ev(`(() => { const c = document.querySelector('#canvasWrap canvas'), k = c.width / c.getBoundingClientRect().width, d = c.getContext('2d').getImageData(Math.round(${x} * k), Math.round(${y} * k), 1, 1).data; return JSON.stringify([d[0], d[1], d[2]]); })()`));
  const pickLayer = (i) => ev(`document.querySelectorAll('#layerList input[type=radio]')[${i}].click()`);
  const layers = JSON.parse(await ev(`JSON.stringify(__workbench.app.project.library.layers.map((l) => [l.key, l.color]))`));

  section('Layer colours');
  await draw(100, 100, 200, 180);                       // layer 1 (blue)
  await pickLayer(1); await page.sleep(150);
  await draw(260, 100, 360, 180);                       // layer 2 (orange), still selected after drawing
  const sel = await ev(`__workbench.editor.state.selection.size`), pxSel = await pixel(310, 150);
  check('a shape just drawn on layer 2 is selected, and shows in layer 2\'s colour, not the selection blue', sel === 1 && pxSel[0] > pxSel[2] + 30, `layer 2 is ${layers[1][1]}, pixel rgb ${pxSel}`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await page.clickEl('#btnUnselect').catch(() => {}); await page.sleep(200);
  const pxOff = await pixel(310, 150), px1 = await pixel(150, 150);
  check('unselected it has the same hue, paler; the shape on layer 1 is blue', pxOff[0] > pxOff[2] + 20 && px1[2] > px1[0] + 20, `layer 2 rgb ${pxOff}, layer 1 rgb ${px1}`);

  section('Locking a layer');
  check('every layer has a padlock in the list, open at first', await ev(`document.querySelectorAll('#layerList .lock').length === __workbench.app.project.library.layers.length && !document.querySelector('#layerList .lock.on')`));
  await page.clickEl('#toolSelect');
  await page.click(cv.x + 310, cv.y + 150); await page.sleep(150);
  check('before locking: a click selects the shape on layer 2', (await ev(`__workbench.editor.state.selection.size`)) === 1);
  await ev(`document.querySelectorAll('#layerList .lock')[1].click()`); await page.sleep(200);
  check('locking layer 2 closes its padlock and drops its shapes from the selection', await ev(`document.querySelectorAll('#layerList .lock')[1].classList.contains('on') && __workbench.app.project.library.layers[1].locked === true && __workbench.editor.state.selection.size === 0`));
  await page.click(cv.x + 310, cv.y + 150); await page.sleep(150);
  check('a click on a locked shape selects nothing', (await ev(`__workbench.editor.state.selection.size`)) === 0);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }))`); await page.sleep(150);
  check('Ctrl+A selects only the shapes on unlocked layers', (await ev(`__workbench.editor.state.selection.size`)) === 1);
  const before = await ev(`${shapes}.length`);
  await draw(420, 100, 520, 180);                       // layer 2 is the active layer, and locked
  check('drawing on the locked layer adds nothing and says why', (await ev(`${shapes}.length`)) === before && /is locked/.test(await ev(`document.body.innerText`)));
  check('the locked shape is still drawn', (await pixel(310, 150))[0] > (await pixel(310, 150))[2] + 20);
  await ev(`document.getElementById('btnDeleteAll').click()`); await page.sleep(300);
  check('Delete all keeps the shapes on locked layers', await ev(`${shapes}.length === 1 && ${shapes}[0].layer === '2/0'`), await ev(`JSON.stringify(${shapes}.map((s) => s.layer))`));
  const saved = JSON.parse(await ev(`__workbench.saveText()`));
  check('the lock is saved with the project', saved.library.layers[1].locked === true);
  await ev(`document.querySelectorAll('#layerList .lock')[1].click()`); await page.sleep(200);
  await page.clickEl('#toolSelect'); await page.click(cv.x + 310, cv.y + 150); await page.sleep(150);
  check('unlocked again: the shape can be selected', (await ev(`__workbench.editor.state.selection.size`)) === 1 && !(await ev(`document.querySelector('#layerList .lock.on')`)));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G16 layers') ? 1 : 0;
