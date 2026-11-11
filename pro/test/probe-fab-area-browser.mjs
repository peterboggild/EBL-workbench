// Fab Studio on a device area over the heavy pattern's L-shape array, in the real page: does the
// layout exposure's dose map show the L-shapes, or a uniform level (Peter, 2026-10-03)?
//   node test/probe-fab-area-browser.mjs        (EBW_URL for the DSW page)
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './cdp.js';
import { pageUrl, SIMS_DIR } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { demoProject, projectToJSON } from '../src/core/project.js';

const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
let dev = library.layers.find((l) => l.purpose === 'device');
if (!dev) { dev = { key: '200/0', name: 'Device area', purpose: 'device', color: '#d4a017', visible: true }; library.layers.push(dev); }
// centred on an L-shape in the middle of the array (as probe-fab-area.mjs)
library.cells[library.top].shapes.push({ id: 'devL', kind: 'rect', layer: dev.key, cx: 101900, cy: -8500, hw: 1200, hh: 650, rot: 0, dose: 100, writeDose: null, groupId: null });
const page = await launch({ width: 1600, height: 1000 });
const W = '__workbench', F = `${W}.fabTab`;
const ev = (e) => page.eval(e);
const setVal = (id, v) => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
const waitFor = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
try {
  await page.goto(pageUrl('?fresh=1'));
  await waitFor(`window.${W}`);
  await ev(`window.confirm = () => true`);
  await ev(`${W}.openText(${JSON.stringify(projectToJSON({ library, psf: demoProject().psf }))}, 'heavy.ebw.json')`);
  await page.sleep(800);
  const frac = process.argv.find((a) => a.startsWith('--frac'));      // --frac=frac | --frac=fracLR: correct + use as writing data first
  if (frac) {
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(600);
    await setVal('exPcMethod', frac.split('=')[1] || 'fracLR');
    await page.clickEl('#exFrRun');
    await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`, 300000);
    await page.clickEl('#exFrApply'); await page.sleep(1500);
    console.log('writing data:', await ev(`!!${W}.app.project.writing`), await ev(`document.getElementById('exFrStatus').textContent.slice(0, 160)`));
  }
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(600);
  console.log('sources:', await ev(`[...document.getElementById('fabSource').options].map(o => o.value + ' = ' + o.textContent).join(' | ')`));
  await setVal('fabSource', 'area:devL'); await setVal('fabMode', '3d');
  await setVal('fabBudget', process.argv[2] ?? 2);
  console.log('sample:', await ev(`document.getElementById('fabSampleInfo').textContent`));
  await page.clickEl('#fabBuild'); await waitFor(`${F}.state.built`);
  await setVal('fabStep', 'spinresist'); await ev(`${F}._test.runStep()`);
  await setVal('fabStep', 'expose'); await setVal('fpSource', 'layout');
  await waitFor(`${F}.state.pendingMaps`, 120000);
  const r = await ev(`(() => { const S = ${F}.state, M = S.pendingMaps, smp = S.sample; let lo = Infinity, hi = -Infinity; for (const m of M) for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const mid = M[Math.floor(M.length / 2)], row = Array.from(mid).map(v => v > (lo + hi) / 2 ? '#' : '.').join('');
    return { maps: M.length, len: mid.length, lo, hi, grid: smp.grid, W: smp.W, D: smp.D, row }; })()`);
  console.log(`dose maps: ${r.maps} x ${r.len}, min ${r.lo.toFixed(1)} max ${r.hi.toFixed(1)}; sample grid ${JSON.stringify(r.grid)} W ${r.W} D ${r.D}`);
  console.log('middle map, above mid-range = #:', r.row);
  console.log('console errors:', page.consoleErrors.slice(0, 3));
} finally { await page.close(); }
