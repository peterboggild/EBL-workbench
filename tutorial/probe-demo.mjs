// What the fresh page holds: demo layout, layers, Fab sources, default PSF mode. For writing tutorial scripts.
import { launch } from '../source/test/cdp.js';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = await launch({ width: 1600, height: 900 });
await page.goto(pathToFileURL(path.join(ROOT, 'EBL Workbench.html')).href + '?fresh=1');
await page.sleep(1500);
const info = await page.eval(`(() => {
  const W = window.__workbench || {};
  const out = { keys: Object.keys(W) };
  try { const L = W.project?.library || W.project?.lib || null; out.libKeys = L ? Object.keys(L) : null;
    out.layers = (L?.layers || []).map((l) => [l.key, l.name, l.purpose || '', l.pec || '']);
    out.cells = (L?.cells || []).map((c) => [c.name, (c.shapes || []).length, (c.refs || []).length]);
  } catch (e) { out.err = String(e); }
  out.psfMode = document.getElementById('psfMode').value;
  out.fabSources = [...document.getElementById('fabSource').options].map((o) => o.value + ' = ' + o.textContent);
  out.fabSteps = [...document.getElementById('fabStep').options].map((o) => o.value);
  out.wafer = ['fabWSurf', 'fabWFlat', 'fabWRot'].map((id) => { const e = document.getElementById(id); return id + ':' + (e.tagName === 'SELECT' ? [...e.options].map((o) => o.value).join('|') : e.value); });
  out.exMethod = document.getElementById('exPcMethod').value;
  out.exFit = document.getElementById('exFrFit').value;
  return out; })()`);
console.log(JSON.stringify(info, null, 1));
await page.close();
