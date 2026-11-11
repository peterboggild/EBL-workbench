// The loading panel in the page: import ChipV11 (61 MB) through the real file input and sample what the
// panel says while it runs; then Open a large project file.
import { launch } from './cdp.js';
import { pageUrl, SIMS_DIR } from './lib.js';
import path from 'node:path';
const page = await launch({ width: 1500, height: 950, strict: true });
const ev = (e) => page.eval(e);
const seen = new Set();
let stop = false;
const watch = (async () => { while (!stop) { try { const m = await ev(`(() => { const b = document.getElementById('busyPanel'); return b && b.style.display !== 'none' ? b.querySelector('.msg').textContent + ' | bar ' + b.querySelector('.fill').style.width + (b.querySelector('.fill').classList.contains('ind') ? ' moving' : '') : ''; })()`); if (m) seen.add(m.replace(/— [\d.]+ \/ [\d.]+ MB/, '— n / N MB').replace(/bar \d+%/, 'bar %')); } catch {} await page.sleep(60); } })();
try {
  await page.send('DOM.enable');
  await page.goto(pageUrl('?fresh=1'));
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [path.join(SIMS_DIR, 'ChipV11 2.gds')] });
  const t0 = Date.now();
  while (Date.now() - t0 < 120000 && !(await ev(`/Import/.test(document.querySelector('#modal h2')?.textContent || '') && document.getElementById('modalBack').classList.contains('show')`))) await page.sleep(100);
  console.log(`import dialog after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.clickEl('#modalBack [data-primary]');
  const t1 = Date.now();
  while (Date.now() - t1 < 120000 && (await ev(`document.querySelector('#modal h2')?.textContent`)) !== 'Exact duplicates') await page.sleep(100);
  console.log(`duplicates dialog after ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  await page.clickEl('#modalBack [data-primary]');
  const t2 = Date.now();
  while (Date.now() - t2 < 180000 && !(await ev(`/Imported/.test(document.getElementById('toast').textContent)`))) await page.sleep(150);
  console.log(`layout built after ${((Date.now() - t2) / 1000).toFixed(1)} s; toast: ${(await ev(`document.getElementById('toast').textContent`)).slice(0, 140)}`);
  stop = true; await watch;
  console.log('panel said:\n  ' + [...seen].join('\n  '));
  console.log('panel hidden at the end:', await ev(`document.getElementById('busyPanel').style.display === 'none'`));
  console.log('console errors:', page.consoleErrors.join(' | ').slice(0, 300) || 'none');
} finally { stop = true; await page.close(); }
