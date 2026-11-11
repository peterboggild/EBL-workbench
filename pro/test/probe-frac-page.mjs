// A full fractured correction of a GDS in the page (helpers on), with the time spent in each stage:
//   node test/probe-frac-page.mjs "<file.gds>"
import path from 'node:path';
import { launch } from './cdp.js';
import { pageUrl } from './lib.js';
const FILE = path.resolve(process.argv[2]);
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
let lastLog = 0; const T0 = Date.now();
const waitFor = async (expr, ms = 3600000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; if (Date.now() - lastLog > 15000) { lastLog = Date.now(); console.log(`  [${((Date.now() - T0) / 1000).toFixed(0)} s] ${await ev(`(document.getElementById('exFrProgStage')?.textContent || '') + ' | ' + (document.getElementById('exFrStatus')?.textContent || '').slice(0, 80) + ' | ' + (document.getElementById('gdsSum')?.textContent || '').slice(0, 60)`)}`); } await page.sleep(250); } console.log('TIMEOUT waiting for', expr.slice(0, 80)); return false; };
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
  console.log('imported');
  await page.sleep(1500);
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await page.sleep(3000);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = ${JSON.stringify(process.env.FIT || 'contour')}; document.getElementById('exFrAcc').value = '25'; const s = document.getElementById('exFrScope'); s.value = 'all'; s.dispatchEvent(new Event('change')); })()`);
  await ev(`window.__st = []; window.__last = ''; window.__t0 = performance.now(); window.__iv = setInterval(() => { const t = document.getElementById('exFrProgStage').textContent.split(':')[0].replace(/…/, ''); if (t !== window.__last) { window.__st.push([t, Math.round(performance.now() - window.__t0)]); window.__last = t; } }, 100);`);
  const t0 = Date.now();
  await page.clickEl('#exFrRun');
  await waitFor(`/Done|rror|ailed/.test(document.getElementById('exFrStatus').textContent)`);
  const total = Date.now() - t0;
  const st = await ev(`window.__st`);
  console.log(`total ${(total / 1000).toFixed(1)} s; status: ${(await ev(`document.getElementById('exFrStatus').textContent`)).slice(0, 120)}`);
  for (let i = 0; i < st.length; i++) console.log(`  ${((st[i][1]) / 1000).toFixed(1).padStart(7)} s  ${st[i][0]}`);
  console.log('stats:', await ev(`JSON.stringify((() => { const s = __workbench.exposureTab.state.frac?.stats; return s && { fragments: s.fragments, helpers: s.helpers, backend: s.backend, native: s.native, iterations: s.iterations, ms: s.ms }; })())`));
  console.log('errors:', page.consoleErrors.join(' | ').slice(0, 400));
} finally { await page.close(); }
