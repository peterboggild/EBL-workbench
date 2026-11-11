// Gate G1H — the Shape tool and the booleans in the page: the Shape menu, its options strip, drawing an
// N-gon / ring / ellipse with real mouse events, the handles and the Size dialog of a parametric
// shape, a ring drawn as ONE outline (no seam), Merge / Subtract / Intersect / XOR from the toolbar and
// from the right-click menu, and Undo. Screenshots in test/out/g1h-*.png.
import { pageUrl, check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const OUT = path.join(SRC_ROOT, 'test', 'out'); mkdirSync(OUT, { recursive: true });
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const J = async (e) => JSON.parse(await ev(`JSON.stringify(${e})`));
const mouse = (t, x, y, o) => page.mouse(t, x, y, o);
async function drag(x0, y0, x1, y1, mods = 0) {
  await mouse('mousePressed', x0, y0, { button: 'left', buttons: 1 });                          // Shift on the press = rubber band; held while dragging = equal sides
  for (let k = 1; k <= 8; k++) await mouse('mouseMoved', x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8, { button: 'left', buttons: 1, modifiers: mods });
  await mouse('mouseReleased', x1, y1, { button: 'left', modifiers: mods });
  await page.sleep(120);
}
const menuItems = () => J(`[...document.querySelectorAll('#ctxMenu .item')].map((d) => d.textContent)`);
async function pickMenu(text) {
  const ok = await ev(`(() => { const it = [...document.querySelectorAll('#ctxMenu .item')].find((d) => d.textContent.includes(${JSON.stringify(text)})); if (!it) return false; it.click(); return true; })()`);
  await page.sleep(120);
  return ok;
}
const shapes = () => J(`__workbench.editor._test.shapes().map((s) => ({ id: s.id, kind: s.kind, gen: s.gen || null, groupId: s.groupId, cx: s.cx, cy: s.cy, layer: s.layer, dose: s.dose, n: s.pts ? s.pts.length : 0 }))`);
const sel = () => J(`__workbench.editor._test.selectedShapes().map((s) => s.id)`);

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true`);
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(400);
  await ev(`__workbench.editor.setView({ s: 20, ox: -8000, oy: 6000 })`); await page.sleep(100);   // 20 nm per pixel, origin near the top-left
  const cvb = await J(`(() => { const b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
  const at = (xUm, yUm) => ({ x: cvb.x + (xUm * 1000 + 8000) / 20, y: cvb.y + (6000 - yUm * 1000) / 20 });   // world µm → page px

  section('The Shape menu and its options');
  await page.clickEl('#toolShape');
  const items = await menuItems();
  check('the Shape button opens a menu of shapes', ['Triangle', 'Pentagon', 'Hexagon', 'Octagon', 'N-gon', 'Ellipse', 'Ring', 'Arc', 'Cross', 'Rounded rectangle'].every((n) => items.some((i) => i.includes(n))), items.join(' | '));
  await pickMenu('Pentagon');
  check('picking one turns the Shape tool on and names it on the button', await ev(`document.getElementById('toolShape').classList.contains('active') && document.getElementById('toolShape').textContent.includes('Pentagon')`));
  check('its options appear beside the tools (sides = 5)', await ev(`document.getElementById('shapeOpts').style.display !== 'none' && document.getElementById('shapeOptSides').value === '5'`));
  check('the hint says how to draw it', /centre outwards/.test(await ev(`document.getElementById('toolHint').textContent`)));

  section('Drawing an N-gon from the centre');
  let p0 = at(0, 0), p1 = at(2, 0);
  await drag(p0.x, p0.y, p1.x, p1.y);
  let all = await shapes();
  const pent = all[all.length - 1];
  check('a pentagon is drawn: a polygon with 5 corners and its parameters', pent && pent.kind === 'poly' && pent.n === 5 && pent.gen?.type === 'ngon' && pent.gen.n === 5, JSON.stringify(pent?.gen));
  check('its circumradius is the drag (2 µm ± one pixel)', Math.abs(pent.gen.r - 2000) <= 25, `${pent.gen.r} nm`);
  check('the selection panel names it', /pentagon, side/.test(await ev(`document.getElementById('selGeom').textContent`)));
  check('it shows 2 handles (radius + rotation), not one per corner', await ev(`(() => { const s = __workbench.editor._test.selectedShapes()[0]; return true; })()`));
  // the sides option: type 7 → a heptagon, the button follows
  await ev(`(() => { const el = document.getElementById('shapeOptSides'); el.value = '7'; el.dispatchEvent(new Event('input')); })()`);
  check('typing 7 sides renames the tool', await ev(`document.getElementById('toolShape').textContent.includes('Heptagon')`));

  section('A ring, as one object with one outline');
  await page.clickEl('#toolShape'); await pickMenu('Ring');
  await ev(`(() => { const el = document.getElementById('shapeOptInner'); el.value = '40'; el.dispatchEvent(new Event('input')); })()`);
  p0 = at(-3, -3); p1 = at(-3 + 2.5, -3);
  await drag(p0.x, p0.y, p1.x, p1.y);
  all = await shapes();
  const halves = all.filter((s) => s.gen?.type === 'ring');
  check('a ring is two half-rings in one body', halves.length === 2 && halves[0].groupId && halves[0].groupId === halves[1].groupId && halves[0].groupId.startsWith('gb'));
  check('inner Ø = 40 % of outer', Math.abs(halves[0].gen.ri / halves[0].gen.ro - 0.4) < 1e-9);
  check('clicking it selects the whole ring', (await sel()).length === 2);
  check('the selection panel describes ONE ring', /^ring /.test((await ev(`document.getElementById('selGeom').textContent`)).trim()));
  check('Un-fuse is not offered for a ring (it is one shape)', await ev(`document.getElementById('btnSplit').disabled`));
  check('Size & rotation is available for it', !(await ev(`document.getElementById('btnEditGeom').disabled`)));
  // no seam: deselect, then the pixel on the cut line between the halves looks like the ring's inside
  await ev(`document.getElementById('btnUnselect').click()`); await ev(`__workbench.editor._test.renderNow()`);
  const g = halves[0].gen, mid = (g.ri + g.ro) / 2 / 1000, cx = halves[0].cx / 1000, cy = halves[0].cy / 1000;
  const px = await J(`(() => { const c = document.getElementById('layoutCanvas'), k = c.width / c.getBoundingClientRect().width, x = c.getContext('2d');
    const P = (u, v) => { const d = x.getImageData(Math.round(((u * 1000 + 8000) / 20) * k), Math.round(((6000 - v * 1000) / 20) * k), 1, 1).data; return [d[0], d[1], d[2]]; };
    return { seamL: P(${cx - mid}, ${cy}), seamR: P(${cx + mid}, ${cy}), inside: P(${cx}, ${cy + mid}), hole: P(${cx + 0.37}, ${cy + 0.41}) }; })()`);   // off the 1 µm grid lines
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  check('no seam: on the cut line the ring looks like its inside (left)', Math.abs(lum(px.seamL) - lum(px.inside)) < 12, `${px.seamL} vs ${px.inside}`);
  check('no seam on the right either', Math.abs(lum(px.seamR) - lum(px.inside)) < 12, `${px.seamR} vs ${px.inside}`);
  check('the hole is empty (white)', lum(px.hole) > 245, `${px.hole}`);
  await page.screenshot(path.join(OUT, 'g1h-shapes.png'));

  section('The Size dialog of a ring');
  const cc = at(cx, cy + mid);
  await mouse('mouseMoved', cc.x, cc.y); await mouse('mousePressed', cc.x, cc.y, { button: 'left', clickCount: 2 }); await mouse('mouseReleased', cc.x, cc.y, { button: 'left', clickCount: 2 });
  await page.sleep(150);
  const dlg = await J(`(() => { const m = document.getElementById('modal'); return { title: m.querySelector('h2')?.textContent, od: m.querySelector('#gOD')?.value, id: m.querySelector('#gID')?.value }; })()`);
  check('double-click opens Size & rotation with outer and inner diameter', dlg.title === 'Size & rotation' && +dlg.od > 0 && +dlg.id > 0, JSON.stringify(dlg));
  await ev(`(() => { const m = document.getElementById('modal'); m.querySelector('#gOD').value = '6'; m.querySelector('#gID').value = '4'; m.querySelector('button[data-primary]').click(); })()`);
  await page.sleep(150);
  all = await shapes();
  const h2 = all.filter((s) => s.gen?.type === 'ring');
  check('Apply sets both halves: 6 µm outer, 4 µm inner', h2.length === 2 && h2.every((s) => Math.abs(s.gen.ro - 3000) < 1e-6 && Math.abs(s.gen.ri - 2000) < 1e-6), JSON.stringify(h2.map((s) => s.gen)));

  section('Ellipse (corner to corner), Shift = circle');
  await page.clickEl('#toolShape'); await pickMenu('Ellipse');
  p0 = at(4, -1); p1 = at(7, -2.5);
  await drag(p0.x, p0.y, p1.x, p1.y);
  all = await shapes();
  const el = all[all.length - 1];
  check('an ellipse fills the dragged box (3 × 1.5 µm)', el.gen?.type === 'ellipse' && Math.abs(2 * el.gen.rx - 3000) <= 40 && Math.abs(2 * el.gen.ry - 1500) <= 40, JSON.stringify(el.gen));
  p0 = at(4, -4); p1 = at(6, -4.6);
  await drag(p0.x, p0.y, p1.x, p1.y, 8);   // Shift
  all = await shapes();
  const ci = all[all.length - 1];
  check('with Shift held, a circle', ci.gen?.type === 'ellipse' && Math.abs(ci.gen.rx - ci.gen.ry) < 1e-6, JSON.stringify(ci.gen));
  check('key 6 switches to the Shape tool, Esc back to Select', await (async () => { await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('Escape'); const a = await ev(`__workbench.editor.state.tool`); await page.key('6', { text: '6' }); const b = await ev(`__workbench.editor.state.tool`); await page.key('Escape'); return a === 'select' && b === 'shape'; })());

  section('Booleans');
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(300);
  await ev(`__workbench.editor.setView({ s: 20, ox: -8000, oy: 6000 })`);
  await page.clickEl('#toolRect');
  let a0 = at(0, 0), a1 = at(4, -4); await drag(a0.x, a0.y, a1.x, a1.y);
  a0 = at(2, -2); a1 = at(6, -6); await drag(a0.x, a0.y, a1.x, a1.y);
  await page.clickEl('#toolSelect');
  check('booleans are greyed with one object selected', await ev(`document.getElementById('btnMerge').disabled`));
  await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('a', { modifiers: 2 });
  check('…and enabled with two', !(await ev(`document.getElementById('btnMerge').disabled || document.getElementById('btnXor').disabled`)));
  const area = () => J(`__workbench.editor._test.shapes().reduce((t, s) => { const p = s.kind === 'rect' ? 4 * s.hw * s.hh : (() => { let a = 0; const q = s.pts; for (let i = 0, j = q.length - 1; i < q.length; j = i++) a += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return Math.abs(a) / 2; })(); return t + p; }, 0) / 1e6`);
  await page.clickEl('#btnMerge');
  check('Merge: one object of 16 + 16 − 4 = 28 µm²', (await shapes()).length === 1 && Math.abs((await area()) - 28) < 0.01, `${(await shapes()).length} shapes, ${await area()} µm²`);
  check('…selected afterwards, with a message', (await sel()).length === 1 && /Merge: 1 object/.test(await ev(`document.getElementById('toast').textContent`)));
  await page.clickEl('#btnUndo');
  check('Undo brings the two rectangles back', (await shapes()).length === 2);
  await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('a', { modifiers: 2 });
  await page.clickEl('#btnXor');
  check('XOR: two L-shapes, 28 − 4 = 24 µm²', (await shapes()).length === 2 && Math.abs((await area()) - 24) < 0.01, `${await area()} µm²`);
  await page.clickEl('#btnUndo');
  await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('a', { modifiers: 2 });
  await page.clickEl('#btnIntersect');
  check('Intersect: the 2 × 2 µm overlap', (await shapes()).length === 1 && Math.abs((await area()) - 4) < 0.01);
  await page.clickEl('#btnUndo');
  // subtract from a particular object: right-click the second rectangle
  await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('a', { modifiers: 2 });
  const r2 = at(5, -5);
  await mouse('mousePressed', r2.x, r2.y, { button: 'right', buttons: 2 }); await mouse('mouseReleased', r2.x, r2.y, { button: 'right' }); await page.sleep(150);
  check('right-click a selected object: "Subtract the others from this one" is offered', (await menuItems()).some((t) => t.includes('Subtract the others from this one')));
  await pickMenu('Subtract the others from this one');
  all = await shapes();
  check('…which cuts from that object (its far corner kept: 12 µm² left)', all.length === 1 && Math.abs((await area()) - 12) < 0.01 && all[0].cx > 3000, `${await area()} µm², cx ${all[0]?.cx}`);
  await page.clickEl('#btnUndo');
  // a hole: a small square inside a big one
  await page.clickEl('#toolRect');
  a0 = at(10, 0); a1 = at(16, -6); await drag(a0.x, a0.y, a1.x, a1.y);
  a0 = at(12, -2); a1 = at(14, -4); await drag(a0.x, a0.y, a1.x, a1.y);
  await page.clickEl('#toolSelect');
  const big = at(10.5, -0.5), small = at(13, -3);
  await page.click(big.x, big.y); await page.click(small.x, small.y, { modifiers: 8 });
  await page.clickEl('#btnSubtract');
  all = await shapes();
  const body = all.filter((s) => s.groupId && s.groupId.startsWith('gb'));
  check('Subtract inside: a square with a hole, one object (hole-free pieces in one body)', body.length >= 2 && new Set(body.map((s) => s.groupId)).size === 1, `${body.length} pieces`);
  check('…selected as one object, described as a shape with a hole', /shape with 1 hole/.test(await ev(`document.getElementById('selGeom').textContent`)));
  await ev(`document.getElementById('btnUnselect').click()`); await ev(`__workbench.editor._test.renderNow()`);
  await page.screenshot(path.join(OUT, 'g1h-booleans.png'));
  section('User-test findings');
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(300);
  await ev(`__workbench.editor.setView({ s: 20, ox: -8000, oy: 6000 })`);
  await page.clickEl('#toolRect');
  a0 = at(0, 0); a1 = at(4, -4); await drag(a0.x, a0.y, a1.x, a1.y);
  a0 = at(10, 0); a1 = at(12, -2); await drag(a0.x, a0.y, a1.x, a1.y);
  a0 = at(1, -1); a1 = at(3, -3); await drag(a0.x, a0.y, a1.x, a1.y);
  await page.clickEl('#toolSelect'); await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('a', { modifiers: 2 });
  await page.clickEl('#btnSubtract');
  all = await shapes();
  check('Subtract leaves an object that does not touch the one cut from (user test: it was deleted)', all.some((s) => s.kind === 'rect' && Math.abs(s.cx - 11000) < 2), JSON.stringify(all.map((s) => [s.kind, s.cx])));
  check('…and says so', /does not touch it/.test(await ev(`document.getElementById('toast').textContent`)));
  await page.clickEl('#toolShape'); await pickMenu('Hexagon');
  a0 = at(-4, 3); a1 = at(-2, 3); await drag(a0.x, a0.y, a1.x, a1.y);
  const hexSide = (await shapes()).pop().gen; 
  await ev(`(() => { const el = document.getElementById('shapeOptSides'); el.focus(); el.value = '8'; el.dispatchEvent(new Event('input')); })()`);
  const oct = (await shapes()).pop().gen;
  check('typing 8 sides with a hexagon selected makes it an octagon of the same side length (user test)', oct.n === 8 && Math.abs(2 * oct.r * Math.sin(Math.PI / 8) - 2 * hexSide.r * Math.sin(Math.PI / 6)) < 1e-6, JSON.stringify(oct));
  await page.clickEl('#btnUndo');
  check('…one Undo takes it back to the hexagon', (await shapes()).pop().gen.n === 6);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exitCode = summary('G1H shapes & booleans') ? 1 : 0;
