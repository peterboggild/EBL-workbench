// Screenshots of Pattern Studio on a large GDS at several zooms, tiled and direct, for looking.
//   EBW_GPU=1 node test/probe-zoomshot.mjs "<file.gds>" <outdir>
import { pageUrl } from './lib.js';
import { launch } from './cdp.js';
import path from 'node:path';
import fs from 'node:fs';
const FILE = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || '.');
fs.mkdirSync(OUT, { recursive: true });
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitFor = async (expr, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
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
  await ev(`(() => { const ed = __workbench.editor, T = ed._test, st = ed.state; ed.fitView(); const c0 = ${JSON.stringify(process.env.CENTER ? process.env.CENTER.split(",").map(Number) : null)}; window.__pz = { s0: st.s, C: c0 ? T.s2w(c0[0], c0[1]) : T.s2w(st.W / 2, st.H / 2) }; })()`);
  for (const z of [1, 8, 64, 512]) for (const mode of ['tiled', 'direct']) {
    await ev(`(() => { window.__ebwNoTiles = ${mode === 'direct'}; const ed = __workbench.editor, T = ed._test, st = ed.state;
      ed.setView({ s: __pz.s0 / ${z}, ox: st.ox, oy: st.oy }); const m = T.s2w(st.W / 2, st.H / 2); st.ox += __pz.C.x - m.x; st.oy += __pz.C.y - m.y;
      for (let k = 0; k < 200; k++) { st.interactUntil = 0; T.renderNow(); if (!T.tiles().missing) break; } })()`);
    await page.sleep(300);
    await page.screenshot(path.join(OUT, `zoom${z}-${mode}.png`));
  }
} finally { await page.close(); }
