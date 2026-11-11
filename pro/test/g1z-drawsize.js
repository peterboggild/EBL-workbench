// Gate G1Z — the size of a shape while it is drawn (Peter, 2026-10-08): dragging out a rectangle shows
// Δx and Δy beside the cursor and in the status bar; a circle shows Δx = Δy = Ø; the tag goes away on
// release, and the numbers are the drawn shape's.
import { pageUrl, check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1500, height: 950 });
const ev = (e) => page.eval(e);
const mouse = (t, x, y, o) => page.mouse(t, x, y, o);
try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true`);
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(400);
  const cv = JSON.parse(await ev(`JSON.stringify((() => { const b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + b.width * 0.35, y: b.top + b.height * 0.4 }; })())`));

  section('Rectangle');
  await page.clickEl('#toolRect');
  await mouse('mousePressed', cv.x, cv.y, { button: 'left', buttons: 1 });
  for (let k = 1; k <= 6; k++) await mouse('mouseMoved', cv.x + 20 * k, cv.y + 12 * k, { button: 'left', buttons: 1 });
  await page.sleep(100);
  const tag = await ev(`(() => { const t = document.getElementById('drawSize'); return { shown: t && t.style.display !== 'none', text: t ? t.textContent : '', status: document.getElementById('stCursor').innerText }; })()`);
  const draft = JSON.parse(await ev(`JSON.stringify((() => { const d = __workbench.editor._test.draft ? __workbench.editor._test.draft() : null; return d; })())`));
  check('while dragging, a tag beside the cursor gives Δx and Δy', tag.shown && /Δx .+ · Δy /.test(tag.text), tag.text);
  check('the status bar shows the same', tag.status.includes(tag.text), tag.status);
  await mouse('mouseReleased', cv.x + 120, cv.y + 72, { button: 'left' });
  await page.sleep(150);
  const shape = JSON.parse(await ev(`JSON.stringify(__workbench.editor._test.shapes().slice(-1)[0])`));
  const fmt = (nm) => (nm >= 1000 ? `${(nm / 1000).toFixed(3)} µm` : `${nm.toFixed(1)} nm`);
  check('the numbers are the drawn rectangle\'s width and height', tag.text === `Δx ${fmt(2 * shape.hw)} · Δy ${fmt(2 * shape.hh)}`, `${tag.text} vs ${fmt(2 * shape.hw)} × ${fmt(2 * shape.hh)}`);
  check('released: the tag is gone', await ev(`document.getElementById('drawSize').style.display === 'none'`));

  section('Circle');
  await page.clickEl('#toolCircle');
  const c2 = { x: cv.x + 300, y: cv.y };
  await mouse('mousePressed', c2.x, c2.y, { button: 'left', buttons: 1 });
  for (let k = 1; k <= 5; k++) await mouse('mouseMoved', c2.x + 10 * k, c2.y + 6 * k, { button: 'left', buttons: 1 });
  await page.sleep(100);
  const ctext = await ev(`document.getElementById('drawSize').textContent`);
  await mouse('mouseReleased', c2.x + 50, c2.y + 30, { button: 'left' });
  await page.sleep(150);
  const circ = JSON.parse(await ev(`JSON.stringify(__workbench.editor._test.shapes().slice(-1)[0])`));
  check('a circle shows Δx = Δy = Ø, its diameter', ctext === `Δx = Δy = Ø ${fmt(2 * circ.r)}`, `${ctext} vs Ø ${fmt(2 * circ.r)}`);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exitCode = summary('G1Z draw size') ? 1 : 0;
