// Gate G5F — stage 5b, fractured proximity correction (DESIGN.md §9b): every object cut into
// edge / corner / line-end / interior / joint fragments that tile it exactly; one global dose
// solve with the full PSF at the fragments' control points; dose classes; arrays kept as
// context-class sub-arrays; the writing data saved with the project; the Exposure tab panel.

import { pageUrl } from './lib.js';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect, makePoly } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureObject, areaOf } from '../src/core/pec/fracture.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { intersectPolygons } from '../src/core/geom/clip.js';
import { defaultPsfSettings, projectToJSON, projectFromJSON } from '../src/core/project.js';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

section('Fracturing: the fragments tile each object exactly');
{
  const ring = (n, r) => Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)]);
  const cases = {
    'pad 10 × 6 µm': [[[0, 0], [10000, 0], [10000, 6000], [0, 6000]]],
    'line 3 µm × 200 nm': [[[0, 0], [3000, 0], [3000, 200], [0, 200]]],
    'bowtie triangle 120 nm': [[[0, 0], [105, 60], [0, 120]]],
    'triangle 1.2 µm': [[[0, 0], [1050, 600], [0, 1200]]],
    'L-shape': [[[0, 0], [2000, 0], [2000, 500], [500, 500], [500, 2000], [0, 2000]]],
    'frame with a hole': [[[0, 0], [3000, 0], [3000, 3000], [0, 3000]], [[500, 500], [500, 2500], [2500, 2500], [2500, 500]]],
    'dot 50 nm': [ring(16, 25)],
    'disc 2 µm': [ring(48, 1000)],
  };
  const expect = {
    'pad 10 × 6 µm': (k) => k.corner === 4 && k.edge > 4 && k.interior > 1,
    'line 3 µm × 200 nm': (k) => k.end === 2 && !k.corner,
    'bowtie triangle 120 nm': (k) => (k.corner ?? 0) >= 2,
    'L-shape': (k) => k.corner === 5,
    'frame with a hole': (k) => k.corner === 4 && k.edge >= 8,
    'dot 50 nm': (k) => k.interior === 1 && !k.corner && (k.edge ?? 0) <= 1,
    'disc 2 µm': (k) => !k.corner && k.edge >= 4,
  };
  for (const [name, polys] of Object.entries(cases)) {
    const f = fractureObject(polys);
    const A = areaOf(polys), Af = f.reduce((a, x) => a + areaOf(x.polys), 0);
    let overlap = 0;
    for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) overlap += Math.abs(areaOf(intersectPolygons(f[i].polys, f[j].polys)));
    const kinds = {}; for (const x of f) kinds[x.kind] = (kinds[x.kind] || 0) + 1;
    // tolerance: the clipper's 1/16 nm grid along the perimeter
    const perim = polys.reduce((a, p) => a + p.reduce((b, q, i) => b + Math.hypot(p[(i + 1) % p.length][0] - q[0], p[(i + 1) % p.length][1] - q[1]), 0), 0);
    const tol = Math.max(1e-4 * A, perim / 16);
    const ok = Math.abs(Af - A) < tol && overlap < tol && (!expect[name] || expect[name](kinds));
    check(`${name}: area and no overlap, fragment kinds as expected`, ok, `${f.length} fragments ${JSON.stringify(kinds)}, area error ${((Af - A) / A).toExponential(1)}, overlap ${(overlap / A).toExponential(1)}`);
  }
  const f = fractureObject(cases['pad 10 × 6 µm']);
  check('targets: edge, corner and end fragments at ½, interior at 1', f.every((x) => (x.kind === 'interior' ? x.target === 1 : x.kind === 'joint' || x.target === 0.5)));
}

section('Global solve: pad + 100 nm grating + isolated line, full PSF');
let solved;
{
  const lib = makeLibrary();
  const top = lib.cells.TOP;
  top.shapes.push(makeRect(0, 0, um(10), um(6), 100));
  for (let i = 0; i < 9; i++) top.shapes.push(makeRect(um(14) + i * 200, 0, 50, um(3), 100));
  top.shapes.push(makeRect(um(20), 0, 50, um(3), 100));
  const P = { library: lib, psf: PSF };
  const before = createEngine(P);
  const r = fractureCorrect(P, { fit: 'control' });
  solved = { P, r };
  const s = r.stats;
  check('converges', s.converged, `${s.iterations} iterations, ${s.ms} ms, ${s.fragments} fragments ${JSON.stringify(s.kinds)}`);
  check('after 64 dose classes every control point within 3 % of its target', s.maxErrQuant < 0.03, Object.entries(s.worst).map(([k, v]) => `${k} ${(100 * v).toFixed(2)} %`).join(', '));
  // independent check: a fresh engine on the writing library, at the controls
  const got = createEngine({ library: r.library, psf: PSF }).doseAt(r.controls.map((c) => [c.x, c.y]));
  const indep = Math.max(...r.controls.map((c, n) => Math.abs(got[n] / c.want - 1)));
  check('a fresh engine on the writing data agrees (no hidden state)', indep < 0.03, `worst ${(100 * indep).toFixed(2)} %`);
  const pick = (kind, fn) => r.controls.filter((c) => c.kind === kind).sort(fn)[0];
  const corner = pick('corner', (a, b) => a.x + a.y - b.x - b.y), end = pick('end', (a, b) => b.x - a.x);
  const d0 = before.doseAt([[corner.x, corner.y], [end.x, end.y]]);
  console.log(`   pad corner ${d0[0].toFixed(1)} → ${corner.got.toFixed(1)}, isolated line end ${d0[1].toFixed(1)} → ${end.got.toFixed(1)} µC/cm² (target 50)`);
  check('pad corner: ¼ of the dose uncorrected, ½ after', d0[0] < 35 && Math.abs(corner.got / 50 - 1) < 0.03);
  const onPad = r.controls.filter((c) => Math.abs(c.x) <= um(10) + 1 && Math.abs(c.y) <= um(6) + 1);
  const mean = (k) => { const c = onPad.filter((x) => x.kind === k); return c.reduce((a, x) => a + x.write, 0) / c.length; };
  check('pad: corners written ≈ 2× the edges (the corner sees ¼ of the forward dose, not ½)', mean('corner') > 1.5 * mean('edge'), `corner ${mean('corner').toFixed(1)}, edge ${mean('edge').toFixed(1)}, interior ${mean('interior').toFixed(1)} µC/cm²`);
  check('the design is untouched', P.library.cells.TOP.shapes.every((x) => x.writeDose === null));
  const cls = new Set(); for (const sh of r.library.cells[r.library.top].shapes) cls.add(sh.doseClass);
  check('dose classes: ≤ 64 used, each shape carries one, log spaced', cls.size <= 64 && [...cls].every(Number.isInteger) && Math.abs(r.classes[1] / r.classes[0] - r.classes[2] / r.classes[1]) < 1e-9, `${cls.size} classes in use`);
}

section('Arrays: context classes, hierarchy kept');
{
  const lib = makeLibrary();
  lib.cells.DOT = makeCell('DOT');
  lib.cells.DOT.shapes.push(makeRect(0, 0, 300, 300, 100));                 // 600 nm squares, 1 µm pitch: 60 µm array > β
  lib.cells.TOP.refs.push(makeRef('DOT', { cols: 60, rows: 60, colStep: [1000, 0], rowStep: [0, 1000] }));
  const P = { library: lib, psf: PSF };
  const r = fractureCorrect(P, { fit: 'control' });
  const W = r.library, refs = W.cells[W.top].refs;
  const elems = refs.reduce((a, x) => a + x.cols * x.rows, 0);
  check('sub-arrays cover all 3600 elements once', elems === 3600, `${refs.length} sub-arrays (context classes)`);
  check('far fewer fragments than elements', r.stats.fragments < 3600, `${r.stats.fragments} fragments`);
  check('converges within 3 % after quantisation', r.stats.converged && r.stats.maxErrQuant < 0.03, `${r.stats.iterations} iterations, worst ${(100 * r.stats.maxErrQuant).toFixed(2)} %`);
  const writes = r.controls.map((c) => c.write);
  check('array corner squares get more dose than the centre square', (() => {
    const at = (x, y) => r.controls.filter((c) => c.kind === 'interior').reduce((b, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(b.x - x, b.y - y) ? c : b));
    return at(0, 0).write > at(30 * 1000, 30 * 1000).write;
  })(), `${Math.min(...writes).toFixed(0)}–${Math.max(...writes).toFixed(0)} µC/cm²`);
  // delivered dose of every element, with the full hierarchy, through the engine
  const pts = []; for (let i = 0; i < 60; i += 7) for (let j = 0; j < 60; j += 7) pts.push([i * 1000 + 300, j * 1000]);
  const got = createEngine({ library: W, psf: PSF }).doseAt(pts);
  const spread = Math.max(...got) / Math.min(...got);
  const got0 = createEngine(P).doseAt(pts), spread0 = Math.max(...got0) / Math.min(...got0);
  check('square edge dose across the array evened out (within the sub-array tiles)', spread < 1.04 && spread0 > 1.1, `max/min ${spread0.toFixed(2)} → ${spread.toFixed(3)}`);
}

section('Contour fit (the default): outline sampled, targets from the short-range PSF');
{
  // the same pad + grating + isolated line as the control-point solve above
  const { P } = solved;
  const r = fractureCorrect(P, {});
  const s = r.stats;
  check('contour is the default fit', s.fit === 'contour' && s.samples > 0, `${s.samples} outline samples`);
  check('converges', s.converged, `${s.iterations} iterations`);
  check('the outline lands on its targets (rms within 3 % after 64 dose classes)', s.outlineRms < 0.03, `rms ${(100 * s.outlineRms).toFixed(2)} %, worst ${(100 * s.outlineWorst).toFixed(2)} %`);
  // no overshoot: across a 100 nm grating line (makeRect takes half-widths), the delivered dose never exceeds the target by more than 10 %
  const e = createEngine({ library: r.library, psf: PSF });
  const line = []; for (let x = um(14) + 4 * 200 - 110; x <= um(14) + 4 * 200 + 110; x += 1) line.push([x, 0]);
  const peak = Math.max(...e.doseAt(line)) / 100;
  check('no overshoot inside a 100 nm line (peak ≤ 1.10 × target)', peak <= 1.10, `peak ${peak.toFixed(3)} × target`);
  // and the line's edges still reach ½: the developed edge sits on the design edge
  const edgeL = e.doseAt([[um(14) + 4 * 200 - 50, 0], [um(14) + 4 * 200 + 50, 0]]).map((v) => v / 100);
  check('the 100 nm line\'s edges at ½ (within 0.05)', edgeL.every((v) => Math.abs(v - 0.5) < 0.05), edgeL.map((v) => v.toFixed(3)).join(' / '));
}
{
  // the 60 × 60 array: edges evened out across it, and at ½
  const lib = makeLibrary();
  lib.cells.DOT = makeCell('DOT');
  lib.cells.DOT.shapes.push(makeRect(0, 0, 300, 300, 100));
  lib.cells.TOP.refs.push(makeRef('DOT', { cols: 60, rows: 60, colStep: [1000, 0], rowStep: [0, 1000] }));
  const r = fractureCorrect({ library: lib, psf: PSF }, {});
  const pts = []; for (let i = 0; i < 60; i += 7) for (let j = 0; j < 60; j += 7) pts.push([i * 1000 + 300, j * 1000]);
  const got = createEngine({ library: r.library, psf: PSF }).doseAt(pts);
  const spread = Math.max(...got) / Math.min(...got), mid = got.reduce((a, b) => a + b, 0) / got.length / 50;
  check('array: edge dose evened out across 60 × 60 (spread < 1.04) and at ½ (within 3 %)', spread < 1.04 && Math.abs(mid - 1) < 0.03, `spread ${spread.toFixed(3)}, mean edge ${mid.toFixed(3)} × ½`);
}

section('Project file round trip');
{
  const { P, r } = solved;
  const proj = { ...P, writing: { library: r.library, method: r.method, params: r.params, classes: r.classes, stats: r.stats, active: true } };
  const back = projectFromJSON(projectToJSON(proj));
  const a = createEngine({ library: r.library, psf: PSF }).doseAt([[0, 0], [um(10), 0]]);
  const b = createEngine({ library: back.writing.library, psf: back.psf }).doseAt([[0, 0], [um(10), 0]]);
  check('writing data survives save/open (same delivered dose)', back.writing.active && Math.abs(a[0] / b[0] - 1) < 1e-9 && Math.abs(a[1] / b[1] - 1) < 1e-9);
}

section('Exposure tab (built file)');
{
  const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
  const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
  mkdirSync(OUT, { recursive: true });
  if (!existsSync(HTML)) { check('built file present', false, 'node build.js'); }
  else {
    const { launch } = await import('./cdp.js');
    const page = await launch({ width: 1600, height: 1250 });
    const W = '__workbench';
    const ev = (e) => page.eval(e);
    const waitFor = async (expr, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
    const txt = (id) => ev(`document.getElementById('${id}').textContent`);
    try {
      // a small project: pad + grating + isolated line
      const { P } = solved;
      await page.goto(pageUrl('?fresh=1'));
      await ev(`${W}.openText(${JSON.stringify(projectToJSON({ library: P.library, psf: P.psf }))}, 'g5f.ebw.json')`);
      await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(300);
      await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); })()`);
      check('method select shows the fractured panel', await ev(`document.getElementById('exPcFracBox').style.display === '' && document.getElementById('exPcShapeBox').style.display === 'none'`));
      await page.clickEl('#exFrRun');
      // the progress bar: sampled while the worker runs (2026-10-02)
      const samples = [];
      for (let t0 = Date.now(); Date.now() - t0 < 120000;) {
        const s = await ev(`(() => { const b = document.getElementById('exFrProg'); return { shown: !b.hidden, w: parseFloat(document.getElementById('exFrProgFill').style.width) || 0, stage: document.getElementById('exFrProgStage').textContent, time: document.getElementById('exFrProgTime').textContent, done: /Done/.test(document.getElementById('exFrStatus').textContent) }; })()`);
        samples.push(s); if (s.done) break; await page.sleep(60);
      }
      const shown = samples.filter((s) => s.shown), widths = shown.map((s) => s.w);
      check('progress bar appears while correcting', shown.length > 0, `${shown.length} of ${samples.length} samples`);
      check('the bar only moves forward', widths.every((w, i) => !i || w >= widths[i - 1]), widths.map((w) => w.toFixed(0)).join(' '));
      check('the bar names a stage and shows a percentage and the time', shown.some((s) => /Fracturing|Short range|Long range|Solving|Rounding|Done/.test(s.stage) && /\d+ % · \d/.test(s.time)), shown.map((s) => s.stage).filter((v, i, a) => a.indexOf(v) === i).join(' | '));
      check('the bar ends full', shown.length && shown.at(-1).w === 100, `${shown.at(-1)?.w} % — ${shown.at(-1)?.stage}`);
      await page.sleep(1800);
      check('the bar goes away after the run', await ev(`document.getElementById('exFrProg').hidden`));
      const done = await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
      check('fracture & correct runs in the worker, with a summary', done && /fragments/i.test(await txt('exFrTable')), (await txt('exFrStatus')).slice(0, 120));
      await page.clickEl('#exFrApply'); await page.sleep(200);
      check('in use as writing data', await ev(`!!${W}.app?.project?.writing?.active || /In use/.test(document.getElementById('exFrStatus').textContent)`), await txt('exFrStatus'));
      check('3D source "Fractured" enabled', await ev(`!document.getElementById('ex3Src').options[1].disabled`));
      check('shot estimate shown', /shots on a 5 nm step/.test(await txt('exShInfo')), await txt('exShInfo'));
      // beam step and current belong to the layer (Pattern Studio); changing them must not make the correction stale
      await page.clickEl('#tabs button[data-tab="layout"]'); await page.sleep(300);
      check('Pattern Studio shows the active layer\'s beam step and current', await ev(`document.getElementById('layerStep').value === '5' && document.getElementById('layerCur').value === '2' && !document.getElementById('layerStep').disabled`));
      check('the beam row fits its panel', await ev(`(() => { const r = document.getElementById('layerBeam'); const p = r.closest('.panel').getBoundingClientRect(), b = r.getBoundingClientRect(); return r.scrollWidth <= r.clientWidth + 1 && b.right <= p.right + 1; })()`));
      await ev(`(() => { for (const [id, v] of [['layerStep', '10'], ['layerCur', '10']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); } })()`);
      await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
      check('the shot estimate follows the layer\'s step and current', /shots on a 10 nm step at 10\.00 nA/.test(await txt('exShInfo')), await txt('exShInfo'));
      check('changing the beam does not make the correction stale', /In use/.test(await txt('exFrStatus')), await txt('exFrStatus'));
      await ev(`(() => { const e = document.getElementById('exFrShow'); e.value = 70; e.dispatchEvent(new Event('input')); })()`);
      await page.sleep(400);
      await page.screenshot(path.join(OUT, 'g5f-01-fragments.png'));
      const saved = await ev(`${W}.saveText()`);
      const o = JSON.parse(saved);
      check('saved project carries the writing data', !!o.writing?.library && o.writing.active === true, `${(saved.length / 1024).toFixed(0)} KB`);
      await ev(`${W}.openText(${JSON.stringify(saved)}, 'g5f2.ebw.json')`); await page.sleep(300);
      check('reopened: still in use', /In use/.test(await txt('exFrStatus')), await txt('exFrStatus'));
      check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
    } finally { await page.close(); }
  }
}

process.exitCode = summary('G5F fractured correction') ? 1 : 0;
