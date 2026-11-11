// What makes the Exposure tab slow on a large GDS: the tab switch, the dose map (worker), the
// 3D surface, and the map's redraw (outlines over the heat image), at several zoom levels.
//   EBW_GPU=1 node test/probe-exposure.mjs "<file.gds>"     (CENTER=x,y canvas px to zoom about)
import { pageUrl } from './lib.js';
import { launch } from './cdp.js';
import path from 'node:path';

const FILE = path.resolve(process.argv[2]);
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitFor = async (expr, ms = 600000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(100); } return false; };
const status = () => ev(`document.getElementById('exStatus').textContent`);
try {
  await page.send('DOM.enable');
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true`);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
  await waitFor(`/BOUNDARY/.test(document.getElementById('gdsSum')?.textContent || '')`);
  await page.clickEl('#modalBack [data-primary]');
  await waitFor(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0) > 1000`);
  await page.sleep(1500);

  // the tab switch: time to the first painted map, and until the worker reports the map
  let t0 = Date.now();
  await page.clickEl('#tabs button[data-tab="exposure"]');
  const tClick = Date.now() - t0;
  await waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`);
  console.log(`tab switch: click returned after ${tClick} ms; dose map ready after ${Date.now() - t0} ms — ${await status()}`);
  // a long task blocking the page: measure the main thread's responsiveness while the 3D runs
  await page.sleep(1000);

  const X = '__workbench.exposureTab', ST = `${X}.state`;
  const c0 = process.env.CENTER ? process.env.CENTER.split(',').map(Number) : null;
  await ev(`(() => { const st = ${ST}; window.__pe = { s0: st.view.s, C: ${c0 ? `${X}._test.s2w(${c0[0]}, ${c0[1]})` : `${X}._test.s2w(st.W / 2, st.H / 2)`} }; })()`);
  for (const z of [1, 4, 16, 64, 256]) {
    await ev(`(() => { const st = ${ST}, T = ${X}._test; st.view.s = __pe.s0 / ${z}; const m = T.s2w(st.W / 2, st.H / 2); st.view.ox += __pe.C.x - m.x; st.view.oy += __pe.C.y - m.y; })()`);
    // the dose map for the new view (what the wheel triggers 140 ms after it stops)
    t0 = Date.now();
    await ev(`${X}._test.computeHeat()`);
    await waitFor(`!/computing/.test(document.getElementById('exStatus').textContent)`);
    const tHeat = Date.now() - t0;
    // the redraw (what every wheel step and every pan move costs), presented frame rate
    const r = await page.send('Runtime.evaluate', { expression: `new Promise((res) => { const st = ${ST}; let n = 0, ms = 0; const t0 = performance.now();
      const loop = () => { const a = performance.now(); ${X}._test.draw(); ms += performance.now() - a; n++; if (performance.now() - t0 < 1000) requestAnimationFrame(loop); else res(JSON.stringify({ fps: n * 1000 / (performance.now() - t0), js: ms / n })); };
      requestAnimationFrame(loop); })`, awaitPromise: true, returnByValue: true });
    const F = JSON.parse(r.result.value);
    console.log(`zoom x${z}: redraw ${F.fps.toFixed(0)} fps (${F.js.toFixed(1)} ms script) · dose map ${tHeat} ms — ${await status()}`);
  }
} finally { await page.close(); }
