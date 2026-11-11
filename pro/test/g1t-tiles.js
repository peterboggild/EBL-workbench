// Gate G1T — Pattern Studio on a large layout (2026-10-05): the spatial index and the cached tiles.
// A 40 000-shape grid of rectangles (above TILE_FROM, so the cell is drawn from tiles). Checks that
// what is on screen is right, not only fast: pixels at a shape and at a gap, hit tests through the
// index, and that an edit, a drag in progress and a layer switched off all reach the screen
// (tiles invalidated); that frames while the wheel is moving render no tiles and catch up after;
// and that a small layout still takes the direct drawing.
import { pageUrl } from './lib.js';
import { check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const W = '__workbench', E = `${W}.editor`, T = `${E}._test`;
// render until every tile is drawn (as the frame loop would), with the view at rest
const settle = `(() => { const st = ${E}.state; for (let k = 0; k < 300; k++) { st.interactUntil = 0; ${T}.renderNow(); if (!${T}.tiles().missing) break; } return ${T}.tiles(); })()`;
// colour at a world point on the canvas (device pixels)
const px = (x, y) => `(() => { const p = ${T}.s2w ? ${T}.w2s(${x}, ${y}) : null; const c = document.getElementById('layoutCanvas'), d = ${E}.state.dpr;
  const v = c.getContext('2d').getImageData(Math.round(p.x * d), Math.round(p.y * d), 1, 1).data; return [v[0], v[1], v[2]]; })()`;
const white = (c) => c[0] > 235 && c[1] > 235 && c[2] > 235;
const tinted = (c) => !white(c);

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true`);

  section('A small layout keeps the direct drawing');
  await ev(settle);
  check('the demo layout is not tiled', !(await ev(`${T}.tiles().tiled`)));

  section('A 40 000-shape layout');
  // 200 × 200 rectangles 400 nm wide on a 1 µm pitch, on the first layer, in the top cell
  await ev(`${E}.mutate('big grid', (lib) => {
    const c = lib.cells[lib.top], proto = JSON.parse(JSON.stringify(c.shapes.find((s) => s.kind === 'rect')));
    c.shapes.length = 0; c.refs.length = 0;
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) c.shapes.push({ ...proto, id: 'g' + i + '_' + j, kind: 'rect', cx: i * 1000, cy: j * 1000, hw: 200, hh: 200, rot: 0, groupId: undefined });
    window.__layer = proto.layer;
  })`);
  await ev(`${E}.fitView()`);
  const t1 = await ev(settle);
  check('it is drawn from tiles, and every tile in view gets drawn', t1.tiled && t1.missing === 0 && t1.drawn > 0, JSON.stringify(t1));
  await ev(`${E}.setView({ s: 20, ox: 50000 - 800 * 20 / 2, oy: 50000 + 500 * 20 / 2 })`);   // 20 nm/px around (50 µm, 50 µm)
  await ev(settle);
  check('a shape is coloured on screen', tinted(await ev(px(50000, 50000))), JSON.stringify(await ev(px(50000, 50000))));
  check('the gap between shapes is white', white(await ev(px(50500, 50500))), JSON.stringify(await ev(px(50500, 50500))));
  const hit = await ev(`(() => { const h = ${T}.hitAny({ x: 50010, y: 49990 }); return h && h.type === 'shape' ? h.s.id : null; })()`);
  check('a click on it picks it through the index', hit === 'g50_50', hit);
  check('a click in the gap picks nothing', (await ev(`${T}.hitAny({ x: 50500, y: 50500 })`)) === null);

  section('Changes reach the screen');
  await ev(`${E}.mutate('move one', (lib) => { const s = lib.cells[lib.top].shapes.find((q) => q.id === 'g50_50'); s.cx += 500; s.cy += 500; })`);
  await ev(settle);
  check('an edit: the shape is gone from where it was …', white(await ev(px(49900, 49900))), JSON.stringify(await ev(px(49900, 49900))));
  check('… and drawn where it went', tinted(await ev(px(50500, 50500))), JSON.stringify(await ev(px(50500, 50500))));
  // a drag in progress: the selection moves under fast changes, the tiles must not hold it
  await ev(`(() => { const ed = ${E}.state; ed.selection = new Set(['g51_51']); const s = ${T}.shapes().find((q) => q.id === 'g51_51'); s.cx -= 500; ${T}.changed('moving', true); })()`);
  await ev(settle);
  check('a drag in progress: the moving shape is drawn at its new place', tinted(await ev(px(50600, 51100))), JSON.stringify(await ev(px(50600, 51100))));
  check('… and not also at its old one', white(await ev(px(51100, 51100))), JSON.stringify(await ev(px(51100, 51100))));
  await ev(`(() => { ${T}.changed('edited'); ${E}.state.selection.clear(); })()`);
  await ev(settle);
  check('after the drag ends it stays there', tinted(await ev(px(50600, 51100))) && white(await ev(px(51100, 51100))));
  await ev(`(() => { const l = ${W}.app.project.library.layers.find((q) => q.key === window.__layer); l.visible = false; ${E}.render(); })()`);
  await ev(settle);
  check('a layer switched off disappears', white(await ev(px(50100, 52100))), JSON.stringify(await ev(px(50100, 52100))));
  await ev(`(() => { const l = ${W}.app.project.library.layers.find((q) => q.key === window.__layer); l.visible = true; })()`);
  await ev(settle);
  check('… and comes back', tinted(await ev(px(50100, 52100))));

  section('Progressive drawing');
  const moving = await ev(`(() => { const ed = ${E}.state; ${E}.setView({ s: 7, ox: 120000, oy: 130000 }); ed.interactUntil = performance.now() + 10000; ${T}.renderNow(); return ${T}.tiles(); })()`);
  check('while the wheel moves, a frame renders no new tile', moving.rendered === 0 && moving.missing > 0, JSON.stringify(moving));
  const caught = await ev(settle);
  check('at rest the frames catch up', caught.missing === 0 && caught.drawn > 0, JSON.stringify(caught));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G1T large-layout tiles') ? 1 : 0;
