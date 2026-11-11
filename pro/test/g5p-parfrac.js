// Gate G5P — the fracture on the helper workers (2026-10-05): the page's correction, with the objects
// fractured in parallel chunks, must be identical to the same correction in one thread (node), shape for
// shape and dose for dose; and the fracture stage must report its progress.

import { check, section, summary, pageUrl } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect, makePoly } from '../src/core/geom/shapes.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings, projectToJSON } from '../src/core/project.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };
// ~2 500 objects of mixed kinds: pads, gratings, L shapes touching each other (joints), an array
const lib = makeLibrary();
const top = lib.cells.TOP;
for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
  const x = um(-110 + 20 * i), y = um(-110 + 20 * j);
  if ((i + j) % 3 === 0) top.shapes.push(makeRect(x, y, um(3 + i % 4), um(2), 100));
  else if ((i + j) % 3 === 1) for (let k = 0; k < 12; k++) top.shapes.push(makeRect(x + k * 300, y, 60, um(3), 100));
  else { top.shapes.push(makePoly([[x, y], [x + 900, y], [x + 900, y + 300], [x + 300, y + 300], [x + 300, y + 1200], [x, y + 1200]], 100)); top.shapes.push(makeRect(x + 1050, y + 150, 150, 150, 100)); }
}
lib.cells.DOT = makeCell('DOT');
lib.cells.DOT.shapes.push(makeRect(0, 0, 200, 200, 100));
top.refs.push(makeRef('DOT', { x: um(130), y: um(-60), cols: 40, rows: 40, colStep: [1000, 0], rowStep: [0, 1000] }));
const P = { library: lib, psf: PSF };
const sig = (r) => { const c = []; for (const [n, cell] of Object.entries(r.library.cells)) for (const s of cell.shapes) c.push(`${n.replace(/_[a-z0-9]+$/, '')}|${s.layer}|${s.frag}|${s.writeDose.toPrecision(10)}|${s.doseClass}|${s.pts.length}|${s.cx.toFixed(4)}|${s.cy.toFixed(4)}`); c.sort(); return c; };

section('Page (fracture on the helpers) vs one thread');
const { launch } = await import('./cdp.js');
// strict: as a student's Chrome opens the file (origin 'null'; helpers must be started by the page)
const page = await launch({ width: 1600, height: 1250, strict: true });
const ev = (e) => page.eval(e), X = '__workbench.exposureTab';
const waitFor = async (expr, ms = 600000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`__workbench.openText(${JSON.stringify(projectToJSON(P))}, 'g5p.ebw.json')`);
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = 'contour'; const s = document.getElementById('exFrScope'); s.value = 'all'; s.dispatchEvent(new Event('change')); })()`);
  // watch the progress label during the fracture stage
  await ev(`window.__fracSeen = []; window.__fracObs = new MutationObserver(() => { const t = document.getElementById('exFrProgStage').textContent; if (/ractur/.test(t)) window.__fracSeen.push(t); }); window.__fracObs.observe(document.getElementById('exFrProgStage'), { childList: true, characterData: true, subtree: true });`);
  const t0 = Date.now();
  await page.clickEl('#exFrRun');
  const done = await waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
  const msPage = Date.now() - t0;
  check('the page run finishes', done, (await ev(`document.getElementById('exFrStatus').textContent`)).slice(0, 160));
  const pr = JSON.parse(await ev(`JSON.stringify((() => { const r = ${X}.state.frac; const shapes = []; for (const [n, c] of Object.entries(r.library.cells)) for (const s of c.shapes) shapes.push([n, s.layer, s.frag, s.writeDose, s.doseClass, s.pts.length, s.cx, s.cy]); return { shapes, params: r.params, helpers: r.stats.helpers, frags: r.stats.fragments }; })())`));
  const seen = await ev(`window.__fracSeen.slice(0, 40)`);
  const params = { ...pr.params }; delete params.beta; delete params.ctxDist;
  const t1 = Date.now();
  const one = fractureCorrect(P, params);
  const msOne = Date.now() - t1;
  const a = pr.shapes.map(([n, l, f, w, c, np, x, y]) => `${n.replace(/_[a-z0-9]+$/, '')}|${l}|${f}|${w.toPrecision(10)}|${c}|${np}|${x.toFixed(4)}|${y.toFixed(4)}`).sort(), b = sig(one);
  let diff = 0; for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) diff++;
  console.log(`   page ${msPage} ms with ${pr.helpers} helpers, ${pr.frags} fragments; one thread (node) ${msOne} ms, ${one.stats.fragments} fragments`);
  check('it used the helpers', pr.helpers >= 2, `${pr.helpers} helpers`);
  check('identical to the one-thread run: every shape, its dose and class', a.length === b.length && diff === 0, `${a.length} vs ${b.length} shapes, ${diff} differ`);
  check('the fracture stage reported objects done as it went', seen.length > 0 && seen.some((t) => /\d/.test(t)), JSON.stringify(seen.slice(0, 3)));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G5P parallel fracture') ? 1 : 0;
