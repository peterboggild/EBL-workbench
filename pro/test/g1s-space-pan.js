// Gate G1S — the hand on Space (2026-10-05): holding Space turns the cursor into a hand and a left
// drag pans, even when it starts on a shape (which must neither move nor be selected); releasing
// Space gives the normal tools back; Alt+drag still pans. Real key and mouse events over CDP.
import { pageUrl } from './lib.js';
import { check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const T = '__workbench.editor._test', E = '__workbench.editor';
const space = (type) => page.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...(type === 'keyDown' ? { text: ' ' } : {}) });
try {
  await page.goto(pageUrl('?fresh=1'));
  section('Hold Space and drag');
  const cv = await page.rect('#layoutCanvas');
  // a point on a shape of the demo layout, in page coordinates
  const on = await ev(`(() => { const r = document.getElementById('layoutCanvas').getBoundingClientRect();
    for (let y = 40; y < r.height - 40; y += 7) for (let x = 40; x < r.width - 40; x += 7) { const h = ${T}.hitAny(${T}.s2w(x, y)); if (h && h.type === 'shape') return { x: x + r.left, y: y + r.top, id: h.s.id, cx: h.s.cx, cy: h.s.cy }; }
    return null; })()`);
  check('found a shape to drag over', !!on);
  await page.mouse('mouseMoved', on.x, on.y);
  await space('keyDown'); await page.sleep(50);
  check('Space held: the cursor is a hand', (await ev(`document.getElementById('layoutCanvas').style.cursor`)) === 'grab');
  check('Space did not scroll the page', (await ev('window.scrollY')) === 0);
  const v0 = await ev(`${E}.getView()`);
  await page.drag(on.x, on.y, on.x + 120, on.y + 60);
  const v1 = await ev(`${E}.getView()`);
  const s1 = await ev(`(() => { const s = ${T}.shapes().find((q) => q.id === ${JSON.stringify(on.id)}); return { cx: s.cx, cy: s.cy, sel: ${E}.state.selection.size }; })()`);
  check('the drag panned the view by the drag', Math.abs((v0.ox - v1.ox) / v0.s - 120) < 2 && Math.abs((v1.oy - v0.oy) / v0.s - 60) < 2, JSON.stringify({ dx: (v0.ox - v1.ox) / v0.s, dy: (v1.oy - v0.oy) / v0.s }));
  check('the shape under the pointer did not move and was not selected', s1.cx === on.cx && s1.cy === on.cy && s1.sel === 0, JSON.stringify(s1));
  check('still a hand after the drag while Space is held', (await ev(`document.getElementById('layoutCanvas').style.cursor`)) === 'grab');
  await space('keyUp'); await page.sleep(50);
  check('Space released: the hand is gone', (await ev(`document.getElementById('layoutCanvas').style.cursor`)) !== 'grab');

  section('Without Space the tools are back; Alt still pans');
  const p = await ev(`(() => { const r = document.getElementById('layoutCanvas').getBoundingClientRect(), s = ${T}.shapes().find((q) => q.id === ${JSON.stringify(on.id)}); const q = ${T}.w2s(s.cx, s.cy); return { x: q.x + r.left, y: q.y + r.top }; })()`);
  const v2 = await ev(`${E}.getView()`);
  await page.drag(p.x, p.y, p.x + 40, p.y);
  const s2 = await ev(`(() => { const s = ${T}.shapes().find((q) => q.id === ${JSON.stringify(on.id)}); return { cx: s.cx }; })()`);
  const v3 = await ev(`${E}.getView()`);
  check('a plain drag on the shape moves the shape, not the view', s2.cx !== on.cx && v3.ox === v2.ox, JSON.stringify({ moved: s2.cx - on.cx, viewDx: v3.ox - v2.ox }));
  await page.drag(cv.x + 30, cv.y + 30, cv.x + 90, cv.y + 30, { modifiers: 1 });   // Alt
  const v4 = await ev(`${E}.getView()`);
  check('Alt+drag still pans', Math.abs((v3.ox - v4.ox) / v3.s - 60) < 2, ((v3.ox - v4.ox) / v3.s).toFixed(1));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G1S Space pans') ? 1 : 0;
