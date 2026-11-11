// The user's case (2026-10-06): "test pattern heavy.gds" opened from file:// in a normal Chrome, Exposure →
// Fractured — long range correction only, Contour, Fine, whole layout → "Failed to construct 'Worker':
// Script at 'blob:null/…' cannot be accessed from origin 'null'" (helpers started inside the worker).
//   node test/probe-heavy-strict.mjs [page url]      (EBW_URL also works)
import { launch } from './cdp.js';
import { pageUrl, SIMS_DIR } from './lib.js';
import path from 'node:path';

const GDS = path.join(SIMS_DIR, 'test pattern heavy.gds');
const url = process.argv[2] || pageUrl('?fresh=1');
const page = await launch({ width: 1600, height: 1000, strict: true });
const ev = (e) => page.eval(e);
const txt = (id) => ev(`document.getElementById('${id}')?.textContent || ''`);
const waitFor = async (expr, ms = 300000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(250); } return false; };
const title = `document.querySelector('#modal h2')?.textContent`;
try {
  await page.send('DOM.enable');
  await page.goto(url);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [GDS] });
  await waitFor(`/Import/.test(${title} || '')`, 60000);
  await page.clickEl('#modalBack [data-primary]');
  await page.sleep(500);
  if ((await ev(title)) === 'Exact duplicates' && (await ev(`document.getElementById('modalBack').classList.contains('show')`))) await page.clickEl('#modalBack [data-primary]');
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(800);
  const methods = await ev(`[...document.getElementById('exPcMethod').options].map((o) => o.value + '=' + o.textContent).join(' | ')`);
  const lr = await ev(`[...document.getElementById('exPcMethod').options].find((o) => /long range correction only/.test(o.textContent))?.value`);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = ${JSON.stringify(lr)}; e.dispatchEvent(new Event('change')); const f = document.getElementById('exFrFit'); f.value = 'contour'; f.dispatchEvent(new Event('change')); })()`);
  const prec = await ev(`(() => { const p = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent === 'Fine')); if (!p) return 'no precision select'; p.value = [...p.options].find((o) => o.textContent === 'Fine').value; p.dispatchEvent(new Event('change')); return p.id; })()`);
  console.log('method', lr, '| precision select', prec, '| options:', methods.slice(0, 200));
  const t0 = Date.now();
  await page.clickEl('#exFrRun');
  const done = await waitFor(`/Done|Failed|Error|error|refus|cannot/.test(document.getElementById('exFrStatus').textContent)`);
  console.log(`after ${((Date.now() - t0) / 1000).toFixed(1)} s, finished: ${done}`);
  console.log('status:', (await txt('exFrStatus')).slice(0, 300));
  console.log('table:', (await txt('exFrTable')).replace(/\s+/g, ' ').slice(0, 500));
  console.log('helpers used:', await ev(`__workbench.exposureTab.state.frac?.stats?.helpers ?? 'n/a'`));
  console.log('console errors:', page.consoleErrors.join(' | ').slice(0, 400) || 'none');
} finally { await page.close(); }
