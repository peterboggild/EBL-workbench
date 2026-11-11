// Gate G5H — high-resolution parts (fractured.js, options.high): layers marked high and zones are
// corrected in full against a base (quick long-range) correction of everything else, then one feedback
// pass. The high parts must come out as good as a full run, with far fewer fragments.

import { check, section, summary } from './lib.js';
import { makeLibrary, makeCell, makeRef, hresZones, highLayers, HRES_LAYER, isExposedPurpose } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings, projectFromJSON, projectToJSON } from '../src/core/project.js';
import { pageUrl } from './lib.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

// a 240 × 240 µm field: pads on 1/0, gratings on 2/0, a dot array on 1/0; 2/0 is the high layer, and one
// zone covers a pad + part of the dot array
const lib = makeLibrary();
const top = lib.cells.TOP;
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
  const x = um(-110 + 40 * i), y = um(-110 + 40 * j);
  if ((i + j) % 3 === 0) top.shapes.push(makeRect(x, y, um(6 + 2 * i), um(5), 100, '1/0'));
  else if ((i + j) % 3 === 1) for (let k = 0; k < 8; k++) top.shapes.push(makeRect(x + k * 300, y, 60, um(4), 100, '2/0'));
  else top.shapes.push(makeRect(x, y, 80, um(8), 100, '1/0'));
}
lib.cells.DOT = makeCell('DOT');
lib.cells.DOT.shapes.push(makeRect(0, 0, 250, 250, 100, '1/0'));
top.refs.push(makeRef('DOT', { x: um(115), y: um(-60), cols: 50, rows: 50, colStep: [1000, 0], rowStep: [0, 1000] }));
lib.layers.find((l) => l.key === '2/0').pec = 'high';
lib.layers.push({ key: HRES_LAYER, name: 'High-resolution PEC zones', color: '#d0368a', visible: true, purpose: 'hres' });
const Z = { x1: um(100), y1: um(-75), x2: um(130), y2: um(-45) };
top.shapes.push(makeRect((Z.x1 + Z.x2) / 2, (Z.y1 + Z.y2) / 2, (Z.x2 - Z.x1) / 2, (Z.y2 - Z.y1) / 2, 0, HRES_LAYER));
const P = { library: lib, psf: PSF };

section('The zone layer and the high layers');
check('the zone layer is not exposed', !isExposedPurpose('hres'));
const zs = hresZones(lib);
check('the zone is read back as a rectangle', zs.length === 1 && Math.abs(zs[0].x1 - Z.x1) < 1 && Math.abs(zs[0].y2 - Z.y2) < 1, JSON.stringify(zs));
check('the high layer is read back', JSON.stringify(highLayers(lib)) === '["2/0"]');
{
  const back = projectFromJSON(projectToJSON(P)).library;
  check('both survive a save and load', back.layers.find((l) => l.key === '2/0').pec === 'high' && hresZones(back).length === 1);
  const old = projectFromJSON(projectToJSON({ library: makeLibrary(), psf: PSF })).library;
  check('an older project gains the zone layer', old.layers.some((l) => l.purpose === 'hres'));
}

section('Full run vs high-resolution parts');
const t0 = Date.now();
const full = fractureCorrect(P, { fit: 'contour' });
const tFull = Date.now() - t0;
const t1 = Date.now();
const hi = fractureCorrect(P, { fit: 'contour', high: { layers: highLayers(lib), zones: hresZones(lib) } });
const tHi = Date.now() - t1;
const H = hi.stats.high;
console.log(`   full: ${full.stats.fragments} fragments, ${tFull} ms; high parts: ${H.fragments} counted of ${hi.stats.fragments} solved, ${H.contextObjects} context objects, ${tHi} ms; feedback ${JSON.stringify(H.feedback)}`);
check('fewer fragments than the full run', hi.stats.fragments < 0.7 * full.stats.fragments);
check('it converges', hi.stats.converged, `${hi.stats.iterations} iterations`);
check('the feedback pass ran and moved the base factors and the high doses by under 2 %', H.feedback && H.feedback.passes === 2 && H.feedback.factorShift < 0.02 && H.feedback.doseShift < 0.02, JSON.stringify(H.feedback));
const inZ = (c) => c.x >= Z.x1 && c.x <= Z.x2 && c.y >= Z.y1 && c.y <= Z.y2;
// controls: every grating (2/0) is reported wherever it is, the zone's pieces too, nothing else
const gratingXs = new Set(top.shapes.filter((s) => s.layer === '2/0').map((s) => Math.round(s.cx / um(40))));
const far = hi.controls.filter((c) => !inZ(c));
check('controls from the high layer all over the chip and from the zone', far.length > 0 && hi.controls.some(inZ) && new Set(far.map((c) => Math.round(c.x / um(40)))).size >= Math.min(4, gratingXs.size), `${hi.controls.length} controls, ${far.length} outside the zone`);
const pts = hi.controls.map((c) => [c.x, c.y]);
const dH = createEngine({ library: hi.library, psf: PSF }).doseAt(pts), dF = createEngine({ library: full.library, psf: PSF }).doseAt(pts);
let wH = 0, wF = 0, dd = 0;
hi.controls.forEach((c, n) => { wH = Math.max(wH, Math.abs(dH[n] / c.want - 1)); wF = Math.max(wF, Math.abs(dF[n] / c.want - 1)); dd = Math.max(dd, Math.abs(dH[n] / dF[n] - 1)); });
check('as good as the full run at every high control (fresh engine, whole layout)', wH < wF + 0.005, `worst ${(100 * wH).toFixed(2)} % (full ${(100 * wF).toFixed(2)} %)`);
check('and agrees with the full run there within 2 %', dd < 0.02, `worst difference ${(100 * dd).toFixed(2)} %`);
{
  // the feedback pass is what brings it there: without it, the same check
  const nf = fractureCorrect(P, { fit: 'contour', high: { layers: highLayers(lib), zones: hresZones(lib) }, feedback: false });
  const d1 = createEngine({ library: nf.library, psf: PSF }).doseAt(pts);
  let e1 = 0; hi.controls.forEach((c, n) => { e1 = Math.max(e1, Math.abs(d1[n] / dF[n] - 1)); });
  console.log(`   without the feedback pass: worst difference from the full run ${(100 * e1).toFixed(2)} %`);
  check('feedback off: one pass, no feedback statistics', !nf.stats.high.feedback && !nf.stats.high.quickFactor);
}
check('no zone-layer shape is written', !Object.values(hi.library.cells).some((c) => c.shapes.some((s) => s.layer === HRES_LAYER)));
const g = createEngine(P).prepare(createEngine(P).bbox).grid;
const sum = (l2) => createEngine({ library: l2, psf: PSF }).raster(g, 'write').reduce((a, v) => a + v, 0);
check('the writing data covers the whole layout', Math.abs(sum(hi.library) / sum(full.library) - 1) < 0.05);
{
  let bad = 0, scaled = 0;
  for (const c of Object.values(hi.library.cells)) { for (const sh of c.shapes) { const v = hi.classes[sh.doseClass]; if (!Number.isInteger(sh.doseClass) || !(Math.abs(v / sh.writeDose - 1) < 1e-9)) bad++; } for (const r of c.refs) if (r.doseScale != null && r.doseScale !== 1) scaled++; }
  check('every shape classed and written at its class value, no dose-scaled references, at most 64 classes in all (base and high parts merged)', bad === 0 && scaled === 0 && hi.classes.length <= 64, `bad ${bad}, scaled ${scaled}, ${hi.classes.length} classes, merging moved a dose by at most ${(100 * hi.stats.classMerge).toFixed(2)} %`);
}

section('In the page');
if (process.env.EBW_SKIP_BROWSER) console.log('   skipped');
else {
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1600, height: 1250 });
  const ev = (e) => page.eval(e), X = '__workbench.exposureTab';
  const txt = (id) => ev(`document.getElementById('${id}').textContent`);
  const waitFor = async (expr, ms = 180000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
  try {
    // the same layout with no layer marked and no zone: the page must refuse and say how to mark one
    const bare = JSON.parse(JSON.stringify(lib));
    delete bare.layers.find((l) => l.key === '2/0').pec;
    bare.cells.TOP.shapes = bare.cells.TOP.shapes.filter((s) => s.layer !== HRES_LAYER);
    await page.goto(pageUrl('?fresh=1'));
    await ev(`__workbench.openText(${JSON.stringify(projectToJSON({ library: bare, psf: PSF }))}, 'g5h.ebw.json')`);
    // Pattern Studio: the setting follows the active layer
    await page.clickEl('#tabs button[data-tab="layout"]'); await page.sleep(400);
    const pecShown = await ev(`!!document.getElementById('layerPec')`);
    await ev(`(() => { const items = [...document.querySelectorAll('#layerList .item')]; const i = __workbench.app.project.library.layers.findIndex((l) => l.key === '2/0'); items[i].querySelector('input[type=radio]').click(); })()`);
    await page.sleep(150);
    check('Pattern Studio has the per-layer setting, standard by default', pecShown && (await ev(`document.getElementById('layerPec').value`)) === 'standard');
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
    await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = 'contour'; const s = document.getElementById('exFrScope'); s.value = 'high'; s.dispatchEvent(new Event('change')); })()`);
    await page.clickEl('#exFrRun'); await page.sleep(300);
    check('nothing marked: refused, with the way to mark something', /Nothing marked/.test(await txt('exFrRegion')) && (await ev(`document.getElementById('exFrProg').hidden`)), await txt('exFrRegion'));
    // mark the layer high in Pattern Studio
    await page.clickEl('#tabs button[data-tab="layout"]'); await page.sleep(400);
    await ev(`(() => { const e = document.getElementById('layerPec'); e.value = 'high'; e.dispatchEvent(new Event('change')); })()`);
    check('marking it high is saved on the layer and shown in the list', (await ev(`__workbench.app.project.library.layers.find((l) => l.key === '2/0').pec`)) === 'high' && /high PEC/.test(await txt('layerList')));
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
    await ev(`(() => { const s = document.getElementById('exFrScope'); s.value = 'high'; s.dispatchEvent(new Event('change')); })()`);
    check('the panel names what is high', /layer 2\/0/.test(await txt('exFrRegion')), await txt('exFrRegion'));
    await page.clickEl('#exFrRun');
    const done = await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
    const tab = await txt('exFrTable');
    check('the run finishes and reports the high parts and the feedback pass', done && /High-resolution parts/.test(tab) && /Feedback pass/.test(tab), (await txt('exFrStatus')).slice(0, 200) + ' / ' + tab.slice(0, 260));
    const fs2 = await ev(`(() => { const r = ${X}.state.frac; return r && { n: r.classes.length, h: !!r.stats.high, fb: r.stats.high && r.stats.high.feedback }; })()`);
    check('64 classes or fewer, feedback statistics present', fs2 && fs2.h && fs2.n <= 64 && fs2.fb && fs2.fb.passes === 2, JSON.stringify(fs2));
    check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
  } finally { await page.close(); }
}

process.exitCode = summary('G5H high-resolution parts') ? 1 : 0;
