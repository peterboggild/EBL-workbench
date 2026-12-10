// Gate G21 (2026-12-09) — the SQUID example (DTU 10855 course project: Al/AlOx/Al junctions) and what it added:
// Ti, Al₂O₃, AZ nLOF 2020, ALD that seals every face, oxidation of a metal, UV layers (purpose 'uv') written as
// a mask by Expose (UV), with an inverted (dark-field) option.
//   engine: node, no browser; the project and its flows: the built page.
import fs from 'node:fs';
import path from 'node:path';
import { check, section, summary, pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { M, isResist } from '../src/core/fab/materials.js';
import { isExposedPurpose, isLithoPurpose } from '../src/core/geom/library.js';
import { squidProject, chipCentres, SQUID, EBL_SCALE } from '../src/core/examples/squid.js';

section('Engine: ALD and oxidation');
{
  const e = createFabEngine();
  e.buildSubstrate({ si: 50, ox: 100, headroom: 300, nmLat: 10, nmVert: 1, w: 400, d: 10 });
  const s = e.state, col = (x) => e.columnMaterials(0, x).filter((c) => c.m !== M.AIR);
  // a 100 nm Al ridge in the middle (lift-off of a slot)
  e.run('spinresist', { thickness: 150, type: 'positive', resist: 'PMMA', contrast: 7, D100: 450 });
  e.run('expose', { source: 'pattern', pattern: 'single', lineW: 100, dose: 900 });
  e.run('develop', { targetResist: 'PMMA', developer: 'MIBK_IPA', devTime: 60 });
  e.run('deposit', { material: 'AL', thickness: 100, method: 'directional' });
  e.run('liftoff', {});
  const ridge = []; for (let x = 0; x < s.W; x++) if (col(x).some((c) => c.m === M.AL)) ridge.push(x);
  check('a 100 nm wide Al ridge', ridge.length === 10, `${ridge.length} columns of 10 nm`);
  const snap = e.capture();
  e.run('deposit', { material: 'AL2O3', thickness: 2, method: 'conformal' });
  const wallC = col(ridge[0] - 1).filter((c) => c.m === M.AL2O3).reduce((a, c) => a + c.y1 - c.y0, 0);
  e.restore(snap);
  const r = e.run('deposit', { material: 'AL2O3', thickness: 2, method: 'ald' });
  const wallA = col(ridge[0] - 1).filter((c) => c.m === M.AL2O3).reduce((a, c) => a + c.y1 - c.y0, 0);
  check('conformal 2 nm on 10 nm voxels: no film on the ridge walls (unchanged)', wallC <= 2, `${wallC} rows beside the ridge`);
  check('ALD seals: one voxel on the walls, the ridge height tall', wallA >= 100 && /seals/.test(r.msg), `${wallA} rows · ${r.msg}`);
  const top = col(ridge[5]);
  check('ALD on the ridge top: 2 nm', top[0].m === M.AL2O3 && top[0].y1 - top[0].y0 === 2, JSON.stringify(top.map((c) => [c.m, c.y1 - c.y0])));
  e.restore(snap);
  const o = e.run('oxidize', { material: 'AL', thickness: 2 });
  const t2 = col(ridge[5]);
  check('oxidation grows into the Al: 2 nm Al₂O₃ over 98 nm Al', t2[0].m === M.AL2O3 && t2[0].y1 - t2[0].y0 === 2 && t2[1].m === M.AL && t2[1].y1 - t2[1].y0 === 98, `${JSON.stringify(t2.map((c) => [c.m, c.y1 - c.y0]))} · ${o.msg}`);
  check('2 nm on 10 nm voxels: top faces only, the walls keep their Al', col(ridge[0]).some((c) => c.m === M.AL && c.y1 - c.y0 >= 98));
  // a sealed void under a film: neither ALD nor oxidation reaches it
  e.restore(snap);
  const g = s.grid[0], yTop = e.columnMaterials(0, ridge[5]).find((c) => c.m === M.AL).y1;
  for (const x of ridge.slice(3, 7)) g[(yTop - 1) * s.W + x] = M.AIR;    // a void at the ridge's foot, inside
  e.run('deposit', { material: 'AL2O3', thickness: 2, method: 'ald' });
  e.run('oxidize', { material: 'AL', thickness: 2 });
  check('a void sealed inside the metal stays empty (no ALD, no oxide)', ridge.slice(3, 7).every((x) => g[(yTop - 1) * s.W + x] === M.AIR));
  check('Ti and Al₂O₃ deposit; nLOF 2020 is a resist', (() => { const f = createFabEngine(); f.buildSubstrate({ si: 50, ox: 0, headroom: 300, nmLat: 10, nmVert: 1, w: 200, d: 10 }); f.run('deposit', { material: 'TI', thickness: 10 }); f.run('spinresist', { thickness: 100, type: 'negative', resist: 'NLOF2020' }); const c = f.columnMaterials(0, 5).filter((q) => q.m !== M.AIR).map((q) => q.m); return c[0] === M.NLOF2020 && c[1] === M.TI && isResist(M.NLOF2020) && isResist(M.NLOF2020_EXP); })());
}

section('The SQUID layout');
const proj = squidProject();
{
  const lib = proj.library, cc = chipCentres();
  check('60 chips on the wafer, rows 6, 8 … 8, 6', Object.keys(cc).length === 60 && lib.cells.WAFER.refs.reduce((a, r) => a + r.cols, 0) === 60);
  check('45 SQUIDs per chip (9 widths × 5 loops) → 2700', lib.cells.CHIP.refs.length === 45 && Object.keys(lib.cells).filter((n) => n.startsWith('SQUID_')).length === 45);
  const R4C1 = lib.cells.SQUID_R4C1.shapes, e2 = R4C1.filter((s) => s.layer === '3/0'), e1 = R4C1.filter((s) => s.layer === '2/0');
  const arm = e2.filter((s) => s.hw > s.hh && s.hh === 250);
  check('R4C1: 500 nm wires, two arms 40 µm from the centre (loop 20 × 80 µm = 1600 µm²)', arm.length === 2 && arm.every((s) => Math.abs(Math.abs(s.cy) - 40000) < 1e-6) && e1.some((s) => s.hw === 250 && s.hh > 40000));
  check('UV layer: not an e-beam layer, but a lithography layer', !isExposedPurpose('uv') && isLithoPurpose('uv') && lib.layers.find((l) => l.key === '1/0').purpose === 'uv');
  check('four device areas on chip D3, and six flows', lib.cells.WAFER.shapes.filter((s) => s.layer === '200/0').length === 4 && proj.fab.flows.length === 6);
  check('EBL steps carry the calibrated dose scale', proj.fab.flows[0].recipe.steps.filter((s) => s.type === 'expose').every((s) => s.params.scale === EBL_SCALE) && SQUID.dose.ebl === 300);
}

section('The project in the page: flows replayed, final devices');
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
check('the project file exists (node tools/make-examples.mjs)', fs.existsSync(file));
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(800);
  check('the project carries the corrected writing doses (PEC applied per layer)', await ev(`Object.values(__workbench.app.project.library.cells).flatMap((c) => c.shapes).filter((s) => s.layer === '2/0' || s.layer === '3/0').every((s) => s.writeDose > 0)`));
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);
  // the layer lists of the two exposure steps
  const lists = JSON.parse(await ev(`(() => { const r = {}; for (const t of ['expose', 'uv_expose']) { const e = document.getElementById('fabStep'); e.value = t; e.dispatchEvent(new Event('change')); r[t] = [...document.getElementById('fpLayer').options].map((o) => o.value); } return JSON.stringify(r); })()`));
  check('Expose (EBL) offers the e-beam layers only; Expose (UV) the UV layer first and no "all layers"', JSON.stringify(lists.expose) === '["","2/0","3/0"]' && lists.uv_expose[0] === '1/0' && !lists.uv_expose.includes(''), JSON.stringify(lists));
  const runFlow = async (id) => {
    await ev(`(async () => { await __workbench.fabTab._test.openFlow(${JSON.stringify(id)}); })()`);
    for (let k = 0; k < 240; k++) { if (await ev(`(() => { const T = __workbench.fabTab, f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)}); return T.state.flow.length === f.recipe.steps.length && !/Replaying/.test(document.getElementById('fabStatus').textContent); })()`)) break; await page.sleep(500); }
    return JSON.parse(await ev(`(() => { const T = __workbench.fabTab, E = T.engine, s = E.state, z = Math.floor(s.D / 2);
      const cols = []; for (let x = 0; x < s.W; x++) cols.push(E.columnMaterials(z, x).filter((c) => c.m !== 0).map((c) => [c.m, Math.round((c.y1 - c.y0) * s.nmVert)]));
      return JSON.stringify({ ok: T.state.flow.every((x) => x.ok !== false), nmLat: s.nmLat, cols }); })()`));
  };
  const has = (col, seq) => { const k = col.map((c) => c[0]).join(','); return k.includes(seq.join(',')); };
  // f1: the 500 nm junction
  const f1 = await runFlow('f1');
  const jn = f1.cols.filter((c) => has(c, [M.AL2O3, M.AL, M.AL2O3, M.AL, M.SIO2]));
  const barrier = jn.length ? jn[Math.floor(jn.length / 2)][2][1] : null;
  check('f1 every step ran', f1.ok);
  check('f1 junction: Al₂O₃ / Al₂ / AlOx / Al₁ / SiO₂ across the 500 nm wire', jn.length * f1.nmLat >= 450 && jn.length * f1.nmLat <= 540, `${jn.length * f1.nmLat} nm wide`);
  check('f1 barrier: 2 nm native oxide + 2.3 nm ALD ≈ 4 nm', barrier === 4, `${barrier} nm`);
  check('f1 Al layers ≈ 100 nm (the report\'s AFM step: 103.5 nm)', jn.length && jn[0][1][1] >= 96 && jn[0][3][1] >= 96);
  // f5: the report's fixes — thinner barrier
  const f5 = await runFlow('f5');
  const jn5 = f5.cols.filter((c) => has(c, [M.AL2O3, M.AL, M.AL2O3, M.AL, M.SIO2]));
  check('f5 (Ar mill + 10 ALD cycles): a 1 nm barrier', f5.ok && jn5.length && jn5[Math.floor(jn5.length / 2)][2][1] === 1, jn5.length ? JSON.stringify(jn5[Math.floor(jn5.length / 2)]) : 'no junction');
  // f3: Al over the Au lead
  const f3 = await runFlow('f3');
  check('f3 Ti 10 / Au 80 on 600 nm SiO₂ under the lead', f3.cols[0].some((c) => c[0] === M.AU && c[1] === 80) && f3.cols[0].some((c) => c[0] === M.TI && c[1] === 10) && f3.cols[0].some((c) => c[0] === M.SIO2 && c[1] === 600));
  check('f3 the first Al lies directly on the Au (as in Fig. A.5)', f3.cols.some((c) => has(c, [M.AL, M.AU, M.TI])));
  check('f3 the Al runs on from the Au onto the SiO₂', f3.cols.some((c) => has(c, [M.AL, M.SIO2])));
  // f6: the first MLA run, pattern not inverted
  const f6 = await runFlow('f6');
  const au = f6.cols.map((c) => c.some((q) => q[0] === M.AU));
  check('f6 (not inverted, negative resist): gold everywhere except on the lead', !au[0] && au[au.length - 1], `lead ${au[0]}, field ${au[au.length - 1]}`);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G21 SQUID example, ALD, oxidation, UV layers') ? 1 : 0;
