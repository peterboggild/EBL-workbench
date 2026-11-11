// How long Pattern Studio frames take on a large GDS, at several zoom levels.
//   node test/probe-zoom.mjs "<file.gds>"
//   EBW_GPU=1   a visible Chrome on the real GPU (default: headless SwiftShader, a CPU renderer —
//               fine for logic, not representative for canvas timing)
//   NOTILES=1   draw directly (no tiles), for comparison
// Per zoom: the first frame after the jump, how many frames (and how long in all) until every
// tile is drawn, and a frame once everything is cached (after a pause, so tiles that turn into
// GPU bitmaps asynchronously have done so).
import { pageUrl } from './lib.js';
import { launch } from './cdp.js';
import path from 'node:path';

const FILE = path.resolve(process.argv[2]);
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitFor = async (expr, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
try {
  await page.send('DOM.enable');
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.__ebwNoTiles = ${process.env.NOTILES === '1'}`);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
  await waitFor(`/BOUNDARY/.test(document.getElementById('gdsSum')?.textContent || '')`);
  const t0 = Date.now();
  await page.clickEl('#modalBack [data-primary]');
  await waitFor(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0) > 1000`);
  console.log(`imported in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.sleep(1500);
  await ev(`(() => { const ed = __workbench.editor, T = ed._test, st = ed.state; ed.fitView(); const c0 = ${JSON.stringify(process.env.CENTER ? process.env.CENTER.split(",").map(Number) : null)}; window.__pz = { s0: st.s, C: c0 ? T.s2w(c0[0], c0[1]) : T.s2w(st.W / 2, st.H / 2) }; })()`);
  const helpers = `const ed = __workbench.editor, T = ed._test, st = ed.state;
    const flush = () => document.getElementById('layoutCanvas').getContext('2d').getImageData(0, 0, 1, 1);
    const frame = () => { st.interactUntil = 0; const a = performance.now(); T.renderNow(); flush(); return performance.now() - a; };
    const info = () => (T.tiles ? T.tiles() : { missing: 0 });`;
  for (const z of [1, 4, 16, 64, 256, 1024]) {
    const r1 = JSON.parse(await ev(`JSON.stringify((() => { ${helpers}
      ed.setView({ s: __pz.s0 / ${z}, ox: st.ox, oy: st.oy });
      const m = T.s2w(st.W / 2, st.H / 2); st.ox += __pz.C.x - m.x; st.oy += __pz.C.y - m.y;
      const first = frame(); let frames = 1, tot = first, i = info();
      while (i.missing && frames < 400) { tot += frame(); frames++; i = info(); }
      return { first, frames, tot, tiled: !!i.tiled };
    })())`));
    await page.sleep(400);
    const r2 = JSON.parse(await ev(`JSON.stringify((() => { ${helpers} const ts = [frame(), frame(), frame(), frame(), frame()]; ts.sort((a, b) => a - b); return ts[2]; })())`));
    // presented frame rate: redraw on every animation frame for a second, as the wheel would
    const fps = await page.send('Runtime.evaluate', { expression: `new Promise((res) => { const T = __workbench.editor._test, st = __workbench.editor.state; let n = 0, ms = 0; const t0 = performance.now();
      const loop = () => { st.interactUntil = 0; const a = performance.now(); T.renderNow(); ms += performance.now() - a; n++; if (performance.now() - t0 < 1000) requestAnimationFrame(loop); else res(JSON.stringify({ fps: n * 1000 / (performance.now() - t0), js: ms / n })); };
      requestAnimationFrame(loop); })`, awaitPromise: true, returnByValue: true });
    const F = JSON.parse(fps.result.value);
    console.log(`zoom x${z}: ${F.fps.toFixed(0)} fps presented, ${F.js.toFixed(1)} ms of script per frame`);
    console.log(`zoom x${z}: first frame ${Math.round(r1.first)} ms, complete after ${r1.frames} frame${r1.frames > 1 ? 's' : ''} / ${Math.round(r1.tot)} ms, then ${Math.round(r2)} ms per frame${r1.tiled ? ' (tiled)' : ''}`);
  }
} finally { await page.close(); }
