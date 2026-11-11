// CPU profile of the main thread while switching to a tab on a large GDS (dev build for names).
//   EBW_URL=file:///.../ebw-dev.html node test/probe-tabprof.mjs "<file.gds>" exposure
import { pageUrl } from './lib.js';
import { launch } from './cdp.js';
import path from 'node:path';
const FILE = path.resolve(process.argv[2]), TAB = process.argv[3] || 'exposure';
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
  await page.sleep(2000);
  await page.send('Profiler.enable');
  await page.send('Profiler.setSamplingInterval', { interval: 500 });
  await page.send('Profiler.start');
  const t0 = Date.now();
  await ev(`document.querySelector('#tabs button[data-tab="${TAB}"]').click()`);
  console.log(`click handler returned after ${Date.now() - t0} ms`);
  await page.sleep(4000);
  const { profile } = await page.send('Profiler.stop');
  const by = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), total = new Map();
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i], n = by.get(id), k = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber}`;
    self.set(k, (self.get(k) || 0) + dt);
    const seen = new Set(); for (let q = id; q != null; q = parent.get(q)) { const m = by.get(q), kk = `${m.callFrame.functionName || '(anon)'}:${m.callFrame.lineNumber}`; if (!seen.has(kk)) { seen.add(kk); total.set(kk, (total.get(kk) || 0) + dt); } }
  });
  console.log('self time:'); [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log(`  ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`));
  console.log('inclusive:'); [...total].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\(root|\(program|\(idle/.test(k)).slice(0, 18).forEach(([k, v]) => console.log(`  ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`));
} finally { await page.close(); }
