// Gate G5W — control points held at the dose limit (fractured.js stats.held, Exposure panel row):
// a control point at the dose floor that still gets too much (or at the cap and still too little)
// cannot be helped by its own dose — overlapping objects, shapes stacked on several exposed layers.
// The solve's error cannot fall below theirs, so they are counted apart and the rest reported alone.
// (The core is tested on the layout as drawn; the page heals overlaps first, see the browser part.)

import { check, section, summary, pageUrl } from './lib.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings, projectToJSON } from '../src/core/project.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };
const pct = (v) => (100 * v).toFixed(1) + ' %';

// two 4 × 4 µm pads overlapping by a 100 nm strip (x 1.9–2.0 µm), the second on 2/0 (both exposed):
// the strip's edge fragments lie inside the other pad and get too much at any dose of their own
// (a large overlap, a pad stacked wholly inside another or a 40 nm one are solved: the doses share it out)
const stacked = makeLibrary();
stacked.cells.TOP.shapes.push(makeRect(0, 0, um(2), um(2), 100), makeRect(3900, 0, um(2), um(2), 100, '2/0'));
const clean = makeLibrary();
clean.cells.TOP.shapes.push(makeRect(0, 0, um(2), um(2), 100));

section('A clean pad: nothing held');
{
  const s = fractureCorrect({ library: clean, psf: PSF }, { fit: 'control' }).stats;
  check('converges, no control point held', s.converged && s.held && s.held.count === 0, `held ${JSON.stringify(s.held)}, maxErr ${pct(s.maxErr)}`);
}

section('Two pads overlapping by 100 nm: the strip\'s control points are held at the floor');
let S;
{
  const r = fractureCorrect({ library: stacked, psf: PSF }, { fit: 'control' });
  S = r.stats;
  const H = S.held;
  check('the solve cannot converge', !S.converged, `maxErr ${pct(S.maxErr)}`);
  check('held points counted, with the worst and where it is', H.count > 0 && H.worst > 0.05 &&Array.isArray(H.at), JSON.stringify(H));
  if (H.at) check('the worst held point is in the overlap strip', H.at[0] >= 1900 - 1 && H.at[0] <= 2000 + 1 && Math.abs(H.at[1]) <= um(2), `at (${H.at.map((v) => (v / 1000).toFixed(3)).join(', ')}) µm`);
  check('the held error is the worst of all', Math.abs(H.worst - Math.max(...Object.values(S.worst))) < 1e-12, `held ${pct(H.worst)}, worst by kind ${JSON.stringify(S.worst)}`);
  check('the others are well apart and much better', H.othersWorst < H.worst / 2, `others ${pct(H.othersWorst)} vs held ${pct(H.worst)}`);
  // independent: every held point is at the floor and still over its target
  const o = r.params, floor = o.minFactor > 0 ? o.minFactor : 1 / o.maxFactor;
  const atFloorOver = r.controls.filter((c) => c.write <= c.base * floor * 1.02 && c.got / c.want - 1 > o.tol).length;
  check('the count matches the controls at the floor and over target', atFloorOver === H.count, `${atFloorOver} from the controls, ${H.count} in stats`);
}

section('In the page: the Exposure panel names them');
if (process.env.EBW_SKIP_BROWSER) console.log('   skipped');
else {
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1600, height: 1250 });
  const ev = (e) => page.eval(e);
  const txt = (id) => ev(`document.getElementById('${id}').textContent`);
  const waitFor = async (expr, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
  const run = async (lib, name) => {
    await ev(`__workbench.openText(${JSON.stringify(projectToJSON({ library: lib, psf: PSF }))}, '${name}')`);
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(400);
    await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = 'control'; })()`);
    await page.clickEl('#exFrRun');
    return waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`);
  };
  try {
    await page.goto(pageUrl('?fresh=1'));
    const done = await run(stacked, 'g5w-stacked.ebw.json');
    const tab = await txt('exFrTable');
    // since 2026-11-17 the page heals overlaps before the correction (core/geom/heal.js: the largest dose wins),
    // so the two overlapping pads are no longer an unsolvable case there: no held points, no such row
    check('stacked pads in the page: the overlap is healed first, so nothing is held at the dose limit', done && !/Held at the dose limit/.test(tab), tab.slice(0, 300));
    const done2 = await run(clean, 'g5w-clean.ebw.json');
    check('clean pad: no such row', done2 && !/Held at the dose limit/.test(await txt('exFrTable')), (await txt('exFrTable')).slice(0, 200));
    check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
  } finally { await page.close(); }
}
process.exitCode = summary('G5W held at the dose limit') ? 1 : 0;
