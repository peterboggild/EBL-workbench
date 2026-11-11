// Large-file probe (2026-10-02): a flat GDS of N × the heavy test pattern, then the built page:
// import, draw, pan, select all, exposure map, project snapshot. Prints timings; no assertions.
//   node test/big-probe.mjs <heavy.gds> <tiles per side> [keep]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { readGds } from '../src/core/gds/read.js';
import { writeGds } from '../src/core/gds/write.js';
import { launch } from './cdp.js';
import { SIMS_DIR } from './lib.js';

const [src, nArg] = process.argv.slice(2), N = +nArg || 4;
const base = readGds(fs.readFileSync(src), { merge: false }).library;
const sh = base.cells[base.top].shapes, pitch = 600000;          // 600 µm per tile
const big = { ...base, cells: { [base.top]: { name: base.top, shapes: [], refs: [] } } };
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const s of sh) { const c = { ...s, id: s.id + '_' + i + '_' + j, cx: s.cx + i * pitch, cy: s.cy + j * pitch, groupId: null }; if (s.pts) c.pts = s.pts; big.cells[base.top].shapes.push(c); }
const bytes = writeGds(big).bytes, file = path.join(os.tmpdir(), `heavy_${N}x${N}.gds`);
fs.writeFileSync(file, bytes);
console.log(`${big.cells[base.top].shapes.length.toLocaleString()} shapes, ${(bytes.length / 1e6).toFixed(1)} MB → ${file}`);

const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const t = async (label, fn) => { const t0 = Date.now(); const r = await fn(); console.log(`${label.padEnd(40)} ${((Date.now() - t0) / 1000).toFixed(2)} s${r != null ? '  ' + r : ''}`); return r; };
const waitFor = async (expr, ms = 600000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
try {
  await page.send('DOM.enable');
  await page.goto(pathToFileURL(path.join(SIMS_DIR, 'EBL Workbench.html')).href + '?fresh=1');
  await ev('window.confirm = () => true');
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await t('read + dialog', async () => { await page.send('DOM.setFileInputFiles', { nodeId, files: [file] }); await waitFor(`document.getElementById('gdsSum')`); });
  await t('import (Import button → layout ready)', async () => { await page.clickEl('#modalBack [data-primary]'); await waitFor(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0) > 1000`); return await ev(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0)`) + ' shapes'; });
  const T = '__workbench.editor._test';
  await t('draw (fit view)', () => ev(`(() => { ${T}.renderNow(); return 'ok'; })()`));
  await t('draw ×10 (zoomed in, panned)', () => ev(`(() => { const E = __workbench.editor, S = E.state; E.setView({ s: 5, ox: 100000, oy: 100000 }); for (let k = 0; k < 10; k++) { S.ox += 2000; ${T}.renderNow(); } return 'ok'; })()`));
  await t('draw (zoomed far out)', () => ev(`(() => { __workbench.editor.fitView(); ${T}.renderNow(); return 'ok'; })()`));
  await t('select all (Ctrl+A)', async () => { await page.key('a', { modifiers: 2, keyCode: 65 }); return await ev(`__workbench.editor.state.selection.size`) + ' selected'; });
  await ev(`__workbench.editor.state.selection.clear()`);
  await t('project snapshot (Save)', () => ev(`(() => __workbench.saveText().length / 1e6 + ' MB')()`));
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await t('exposure map (delivered, fit view)', async () => { await waitFor(`/cells of/.test(document.getElementById('exStatus').textContent) || /error|polygons within/i.test(document.getElementById('exStatus').textContent)`); return await ev(`document.getElementById('exStatus').textContent`); });
  console.log('console errors:', page.consoleErrors.length ? page.consoleErrors.slice(0, 3).join(' | ') : 'none');
  const mem = await page.send('Runtime.getHeapUsage').catch(() => null);
  if (mem) console.log(`JS heap used ${(mem.usedSize / 1e6).toFixed(0)} MB`);
} catch (e) { console.log('ERROR', e.message); }
finally { await page.close(); if (!process.argv.includes('keep')) fs.unlinkSync(file); }   // pass 'keep' to reuse the file
