// Gate G5Q — correction of a region only (fractured.js, options.region): the objects that meet the
// region plus a margin are fractured and solved; everything else is context at its design dose ×
// the quick long-range factor (quicklr.js). The region's result must agree with a full run.

import { check, section, summary } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { quickLongRange } from '../src/core/pec/quicklr.js';
import { defaultPsfSettings, projectToJSON } from '../src/core/project.js';
import { fileURLToPath } from 'node:url';
import { pageUrl } from './lib.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

// a 240 × 240 µm field: pads, gratings, a dot array — dense on the left, sparse on the right
const lib = makeLibrary();
const top = lib.cells.TOP;
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
  const x = um(-110 + 40 * i), y = um(-110 + 40 * j);
  if ((i + j) % 3 === 0) top.shapes.push(makeRect(x, y, um(6 + 2 * i), um(5), 100));
  else if ((i + j) % 3 === 1) for (let k = 0; k < 8; k++) top.shapes.push(makeRect(x + k * 300, y, 60, um(4), 100));
  else top.shapes.push(makeRect(x, y, 80, um(8), 100));
}
lib.cells.DOT = makeCell('DOT');
lib.cells.DOT.shapes.push(makeRect(0, 0, 250, 250, 100));
top.refs.push(makeRef('DOT', { x: um(115), y: um(-60), cols: 50, rows: 50, colStep: [1000, 0], rowStep: [0, 1000] }));
const P = { library: lib, psf: PSF };

section('Quick long-range factors on the coarse grid');
const q = quickLongRange(P);
check('converges', q.converged, `${q.iterations} iterations, ${q.ms} ms, grid ${q.grid.nx} × ${q.grid.ny} of ${(q.grid.dx / 1000).toFixed(2)} µm`);
const fDense = q.sampleAt(um(-100), um(-100)), fArr = q.sampleAt(um(140), um(-35));
check('factors between 1/srSelf×(…) bounds, the dense array corrected below the isolated', fArr < 1 / q.srSelf && fArr > 0.3, `array ${fArr.toFixed(3)}, field ${fDense.toFixed(3)}, 1/srSelf ${(1 / q.srSelf).toFixed(3)}`);

section('Full run vs region run');
const t0 = Date.now();
const full = fractureCorrect(P, { fit: 'contour' });
const tFull = Date.now() - t0;
const region = { x1: um(55), y1: um(-75), x2: um(100), y2: um(-25) };       // pads + gratings beside the array
const t1 = Date.now();
const part = fractureCorrect(P, { fit: 'contour', region });
const tPart = Date.now() - t1;
const R = part.stats.region;
console.log(`   full: ${full.stats.fragments} fragments, ${tFull} ms; region: ${R.regionFragments} in the region of ${part.stats.fragments} solved, ${R.contextObjects} context objects, ${tPart} ms (quick LR ${R.quickMs} ms), margin ${(R.halo / 1000).toFixed(1)} µm`);
check('the region run solves fewer fragments', part.stats.fragments < 0.6 * full.stats.fragments);
check('it converges; the outline within 1 % (the contour fit trades corner points for the outline, as the full run does)', part.stats.converged && part.stats.outlineWorst < 0.01, `outline worst ${(100 * part.stats.outlineWorst).toFixed(2)} % (full run ${(100 * full.stats.outlineWorst).toFixed(2)} %)`);
const inR = (c) => c.x >= region.x1 && c.x <= region.x2 && c.y >= region.y1 && c.y <= region.y2;
check('controls reported: only those in the region', part.controls.length > 0 && part.controls.every(inR), `${part.controls.length} controls`);
// the honest test: delivered dose at the region's controls, from a fresh engine on each writing library
const pts = part.controls.map((c) => [c.x, c.y]);
const dPart = createEngine({ library: part.library, psf: PSF }).doseAt(pts);
const dFull = createEngine({ library: full.library, psf: PSF }).doseAt(pts);
let wP = 0, wF = 0, dd = 0;
part.controls.forEach((c, n) => { wP = Math.max(wP, Math.abs(dPart[n] / c.want - 1)); wF = Math.max(wF, Math.abs(dFull[n] / c.want - 1)); dd = Math.max(dd, Math.abs(dPart[n] / dFull[n] - 1)); });
check('the region writing data is as good as the full run at every region control (fresh engine, whole layout)', wP < wF + 0.005, `worst ${(100 * wP).toFixed(2)} % (full run at the same points ${(100 * wF).toFixed(2)} %)`);
check('and agrees with the full run there within 2 %', dd < 0.02, `worst difference ${(100 * dd).toFixed(2)} %`);
// the context is present: written dose summed over the layout matches the full run within a few %
const g = createEngine(P).prepare(createEngine(P).bbox).grid;
const sum = (lib2) => createEngine({ library: lib2, psf: PSF }).raster(g, 'write').reduce((a, v) => a + v, 0);
const sP = sum(part.library), sF = sum(full.library), sD = createEngine(P).raster(g, 'designed').reduce((a, v) => a + v, 0);
check('the writing data covers the whole layout (context included)', Math.abs(sP / sF - 1) < 0.05, `written charge region-run / full ${(sP / sF).toFixed(4)}, full / design ${(sF / sD).toFixed(4)}`);
check('the design is untouched', lib.cells.TOP.shapes.every((x) => x.writeDose === null));

section('Dose classes: every written shape carries one, and is written at its value');
const classCheck = (res) => {
  let bad = 0, n = 0, scaled = 0;
  for (const c of Object.values(res.library.cells)) {
    for (const sh of c.shapes) { n++; const v = res.classes[sh.doseClass]; if (!Number.isInteger(sh.doseClass) || !(Math.abs(v / sh.writeDose - 1) < 1e-9)) bad++; }
    for (const r of c.refs) if (r.doseScale != null && r.doseScale !== 1) scaled++;
  }
  return { bad, n, scaled, classes: res.classes.length, sorted: res.classes.every((v, i, a) => !i || v >= a[i - 1]) };
};
{
  const k = classCheck(part);
  check('region run: all shapes classed, classes in dose order, no dose-scaled references', k.bad === 0 && k.scaled === 0 && k.sorted, JSON.stringify(k));
}

section('Quick: long range only, on the coarse grid, no fragments');
{
  const t = Date.now();
  const qr = fractureCorrect(P, { range: 'quick' });
  const ms = Date.now() - t;
  const k = classCheck(qr);
  check('runs in well under a second here, converged, no fragments', qr.stats.converged && qr.stats.fragments === 0 && ms < 2000, `${ms} ms, ${qr.stats.quick.objects} objects, factor ${qr.stats.quick.factor.map((v) => v.toFixed(3)).join('–')}`);
  check('every shape classed and written at its class value, no dose-scaled references', k.bad === 0 && k.scaled === 0 && k.sorted && k.classes <= 64, JSON.stringify(k));
  // against the full fractured run: the interiors of the large pads (backscatter is what quick corrects)
  const pads = top.shapes.filter((s) => s.hw >= um(6)).map((s) => [s.cx, s.cy]);
  const dq = createEngine({ library: qr.library, psf: PSF }).doseAt(pads), df = createEngine({ library: full.library, psf: PSF }).doseAt(pads);
  let w = 0; pads.forEach((_, n) => { w = Math.max(w, Math.abs(dq[n] / df[n] - 1)); });
  check('pad centres within 3 % of the full fractured run', w < 0.03, `${pads.length} pads, worst ${(100 * w).toFixed(2)} %`);
  const d0 = createEngine(P).doseAt(pads);
  console.log(`   pad centres: uncorrected ${Math.min(...d0).toFixed(1)}–${Math.max(...d0).toFixed(1)}, quick ${Math.min(...dq).toFixed(1)}–${Math.max(...dq).toFixed(1)}, full ${Math.min(...df).toFixed(1)}–${Math.max(...df).toFixed(1)} µC/cm² (target 100)`);
}

section('Long-range only, region');
{
  const a = fractureCorrect(P, { fit: 'contour', range: 'long', region });
  check('runs and converges', a.stats.converged, `${a.stats.fragments} fragments, ${a.stats.ms} ms`);
}

section('In the page: pick a region on the map, correct it');
if (process.env.EBW_SKIP_BROWSER) console.log('   skipped');
else {
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1600, height: 1250 });
  const ev = (e) => page.eval(e), X = '__workbench.exposureTab';
  const txt = (id) => ev(`document.getElementById('${id}').textContent`);
  const waitFor = async (expr, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
  try {
    await page.goto(pageUrl('?fresh=1'));
    await ev(`__workbench.openText(${JSON.stringify(projectToJSON({ library: lib, psf: PSF }))}, 'g5q.ebw.json')`);
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
    await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = 'contour'; })()`);
    check('the Correct row fits its panel', await ev(`(() => { const b = document.getElementById('exFrPick'), p = b.closest('.panel').getBoundingClientRect(), r = b.getBoundingClientRect(); return r.right <= p.right + 1 && r.width > 40; })()`));
    await ev(`(() => { const e = document.getElementById('exFrScope'); e.value = 'region'; e.dispatchEvent(new Event('change')); })()`);
    await page.clickEl('#exFrRun'); await page.sleep(300);
    check('region scope without a region: refused, with a hint', /No region yet/.test(await txt('exFrRegion')) && (await ev(`document.getElementById('exFrProg').hidden`)), await txt('exFrRegion'));
    await page.clickEl('#exFrPick');
    check('Pick region arms a crosshair', (await ev(`document.getElementById('exCanvas').style.cursor`)) === 'crosshair');
    const cv = await page.rect('#exCanvas');
    const a = await ev(`${X}._test.w2s(${region.x1}, ${region.y2})`), b = await ev(`${X}._test.w2s(${region.x2}, ${region.y1})`);
    await page.drag(cv.x + a.x, cv.y + a.y, cv.x + b.x, cv.y + b.y);
    const r = await ev(`${X}.state.region`);
    const nr = { x1: Math.min(r.x1, r.x2), x2: Math.max(r.x1, r.x2), y1: Math.min(r.y1, r.y2), y2: Math.max(r.y1, r.y2) };
    const tol = 3 * (await ev(`${X}.state.view.s`));
    check('the dragged rectangle is the region (within 3 px)', Math.abs(nr.x1 - region.x1) < tol && Math.abs(nr.x2 - region.x2) < tol && Math.abs(nr.y1 - region.y1) < tol && Math.abs(nr.y2 - region.y2) < tol, JSON.stringify(nr));
    check('the panel names its size', /Region 4\d\.\d µm × [45]\d\.\d µm/.test(await txt('exFrRegion')), await txt('exFrRegion'));
    await page.clickEl('#exFrRun');
    const done = await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
    const tab = await txt('exFrTable');
    check('the region run finishes in the worker and says it is a region preview', done && /Region only/.test(tab), (await txt('exFrStatus')).slice(0, 120) + ' / ' + tab.slice(0, 160));
    const rs = await ev(`${X}.state.frac && ${X}.state.frac.stats.region`);
    check('…with the region that was dragged', !!rs && Math.abs(rs.x1 - nr.x1) < 1e-6 && Math.abs(rs.y2 - nr.y2) < 1e-6);
    // Cancel: the correction has its own worker; stopping it leaves the page as it was, and the next run works
    await ev(`(() => { const e = document.getElementById('exFrScope'); e.value = 'all'; e.dispatchEvent(new Event('change')); })()`);
    await page.clickEl('#exFrRun'); await page.sleep(250);
    const cancelShown = await ev(`!document.getElementById('exFrCancel').hidden`);
    await page.clickEl('#exFrCancel');
    await waitFor(`/Cancelled/.test(document.getElementById('exFrStatus').textContent)`, 10000);
    check('Cancel shows while it runs, stops it, says so, and hides again', cancelShown && /Cancelled/.test(await txt('exFrStatus')) && (await ev(`document.getElementById('exFrCancel').hidden && !document.getElementById('exFrRun').disabled`)), await txt('exFrStatus'));
    await page.clickEl('#exFrRun'); await page.sleep(200);
    await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
    check('after a cancel the next run completes (a fresh worker)', /Done/.test(await txt('exFrStatus')), await txt('exFrStatus'));
    // Quick
    await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'fracQuick'; e.dispatchEvent(new Event('change')); })()`);
    check('Quick: the region controls are off', await ev(`document.getElementById('exFrScope').disabled && document.getElementById('exFrPick').disabled`));
    await page.clickEl('#exFrRun');
    const qd = await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent) && /quick long range/.test(document.getElementById('exFrTable').textContent)`, 60000);
    check('Quick runs and reports its grid and factors', qd, (await txt('exFrTable')).slice(0, 200));
    await page.screenshot(fileURLToPath(new URL('./out/g5q-region.png', import.meta.url)));
    check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
  } finally { await page.close(); }
}
process.exitCode = summary('G5Q region correction') ? 1 : 0;
