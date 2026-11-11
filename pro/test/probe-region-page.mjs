// A dot grid (circles, 40 x 30 at 1 um) written as GDS, imported in the built page, then a region
// correction from the Exposure tab. Reports the fragment counts and any page error.
//   EBW_URL=... node test/probe-region-page.mjs [contour|control]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './cdp.js';
import { pageUrl } from './lib.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { writeGds } from '../src/core/gds/write.js';
const L = makeLibrary('LIB', 'DOTS');
for (let i = 0; i < 40; i++) for (let j = 0; j < 30; j++) L.cells.DOTS.shapes.push({ id: `c${i}_${j}`, kind: 'circle', layer: '1/0', cx: 56000 + i * 1000, cy: -104000 - j * 1000, rot: 0, r: 150, dose: 300 });
const FILE = path.join(os.tmpdir(), 'dots-probe.gds');
const out = writeGds(L);
fs.writeFileSync(FILE, Buffer.from(out.bytes));
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
try {
  await page.send('DOM.enable');
  await page.goto(process.env.EBW_URL || pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.__errs = []; window.addEventListener('error', (e) => __errs.push(e.message + ' @ ' + (e.error && e.error.stack || ''))); window.addEventListener('unhandledrejection', (e) => __errs.push('rej ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)))`);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
  await page.sleep(2500);
  await page.clickEl('#modalBack [data-primary]');
  await page.sleep(1500);
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await page.sleep(3000);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = ${JSON.stringify(process.argv[2] || 'contour')}; const s = document.getElementById('exFrScope'); s.value = 'region'; s.dispatchEvent(new Event('change')); __workbench.exposureTab.state.region = { x1: 74650, y1: -118350, x2: 78750, y2: -116050 }; })()`);
  await page.clickEl('#exFrRun');
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) { const s = await ev(`document.getElementById('exFrStatus').textContent`); if (/Done|rror|ailed|fragment/.test(s) && !/…/.test(s)) break; await page.sleep(500); }
  console.log('status:', (await ev(`document.getElementById('exFrStatus').textContent`)).slice(0, 300));
  console.log('stats:', await ev(`JSON.stringify((() => { const s = __workbench.exposureTab.state.frac?.stats; return s && { fragments: s.fragments, region: s.region && { rf: s.region.regionFragments, ctx: s.region.contextObjects }, backend: s.backend, helpers: s.helpers }; })())`));
  console.log('errors:', JSON.stringify(await ev('window.__errs')).slice(0, 1500), '| console:', page.consoleErrors.join(' | ').slice(0, 800));
} finally { await page.close(); }
