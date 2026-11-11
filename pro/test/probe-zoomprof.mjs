// CPU profile of one Pattern Studio frame on a large GDS at zoom x1 and x1024 (dev build).
//   EBW_URL=file:///.../ebw-dev.html node test/probe-zoomprof.mjs "<file.gds>"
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
  await ev(`window.confirm = () => true`);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
  await waitFor(`/BOUNDARY/.test(document.getElementById('gdsSum')?.textContent || '')`);
  await page.clickEl('#modalBack [data-primary]');
  await waitFor(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0) > 1000`);
  await page.sleep(1500);
  await page.send('Profiler.enable');
  await page.send('Profiler.setSamplingInterval', { interval: 200 });
  for (const z of [1, 1024]) {
    await ev(`(() => { const ed = __workbench.editor, T = ed._test, st = ed.state; ed.fitView(); const s0 = st.s, C = T.s2w(st.W/2, st.H/2); ed.setView({ s: s0 / ${z}, ox: st.ox, oy: st.oy }); const m = T.s2w(st.W/2, st.H/2); st.ox += C.x - m.x; st.oy += C.y - m.y; T.renderNow(); })()`);
    await page.send('Profiler.start');
    await ev(`(() => { const T = __workbench.editor._test; for (let k = 0; k < 3; k++) { T.renderNow(); document.getElementById('layoutCanvas').getContext('2d').getImageData(0,0,1,1); } })()`);
    const { profile } = await page.send('Profiler.stop');
    const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const dt = profile.timeDeltas; let tot = 0;
    profile.samples.forEach((id, i) => { const n = byId.get(id); const k = n.callFrame.functionName || '(anon)'; self.set(k, (self.get(k) || 0) + dt[i]); tot += dt[i]; });
    console.log(`\nzoom x${z}: ${(tot / 3000).toFixed(0)} ms per frame; self time:`);
    [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log(`  ${(v / 3000).toFixed(0).padStart(5)} ms  ${k}`));
  }
} finally { await page.close(); }
