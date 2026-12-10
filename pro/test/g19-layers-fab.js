// Gate G19 — in the page (2026-11-17): overlapping shapes are exposed once (the exposure worker heals the
// layout it is sent), Pattern Studio no longer draws an overlap darker, and Fab Studio's Expose step can
// write one layer of the layout alone — a lithography step per layer.
import { pageUrl, check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1600, height: 1100, strict: true });
const ev = (e) => page.eval(e);
const W = '__workbench', F = `${W}.fabTab`;
const setVal = (id, v, e = 'input') => ev(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.value = ${JSON.stringify(String(v))}; el.dispatchEvent(new Event(${JSON.stringify(e)})); })()`);
const um = (v) => v * 1000;
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  // a project of its own: layer 1 a pad on the left with a second shape overlapping half of it, layer 2 a pad
  // on the right, and a device area across both
  await ev(`(() => { const p = JSON.parse(${W}.saveText()); const top = p.library.cells[p.library.top];
    const rect = (id, layer, x1, x2, y, dose) => ({ id, kind: 'rect', layer, cx: (x1 + x2) / 2, cy: 0, rot: 0, hw: (x2 - x1) / 2, hh: y, dose, writeDose: null, groupId: null });
    top.shapes = [rect('a', '1/0', 0, ${um(10)}, ${um(2)}, 100), rect('b', '1/0', ${um(5)}, ${um(10)}, ${um(2)}, 100), rect('c', '2/0', ${um(20)}, ${um(30)}, ${um(2)}, 100), rect('dev', '200/0', ${um(-5)}, ${um(35)}, ${um(3)}, 0)];
    top.refs = []; p.writing = null; delete p.session; ${W}.openText(JSON.stringify(p), 'layers.ebw.json'); })()`);
  await page.sleep(600);

  section('Overlaps are exposed once');
  const des = JSON.parse(await ev(`(async () => { const c = ${W}.app.exposure; c.setProject(${W}.app.project, ${W}.app.version); const r = await c.request('points', { points: [[${um(7.5)}, 0], [${um(2.5)}, 0], [${um(25)}, 0]], fields: ['designed'] }); return JSON.stringify(Array.from(r.values.designed)); })()`));
  check('two shapes of dose 100 overlapping: the overlap gets 100, not 200', Math.abs(des[0] - 100) < 1e-6 && Math.abs(des[1] - 100) < 1e-6 && Math.abs(des[2] - 100) < 1e-6, des.join(' '));
  check('the design keeps both shapes as drawn', (await ev(`${W}.app.project.library.cells[${W}.app.project.library.top].shapes.filter((s) => s.layer === '1/0').length`)) === 2);
  // Pattern Studio: the overlap is drawn no darker than the rest of the two shapes
  await ev(`${W}.app.showTab('layout')`); await page.sleep(300); await page.clickEl('#btnFit'); await page.sleep(400);
  const px = JSON.parse(await ev(`(() => { const E = ${W}.editor, c = document.querySelector('#canvasWrap canvas'), g = c.getContext('2d'), st = E.state, k = st.dpr;
    const at = (x, y) => { const sx = (x - st.ox) / st.s, sy = (st.oy - y) / st.s, d = g.getImageData(Math.round(sx * k), Math.round(sy * k), 1, 1).data; return [d[0], d[1], d[2]]; };
    return JSON.stringify([at(${um(2.5)}, ${um(1)}), at(${um(7.5)}, ${um(1)})]); })()`));
  check('Pattern Studio draws the overlap no darker than the shapes around it', Math.max(...px[0].map((v, i) => Math.abs(v - px[1][i]))) <= 3 && px[0][2] > px[0][0] + 20, JSON.stringify(px));

  section('Fab Studio: one layer per lithography step');
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(400);
  await ev(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[0].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d', 'change');
  await ev(`window.confirm = () => true`); await page.clickEl('#fabBuild'); await page.sleep(400);
  await setVal('fabStep', 'spinresist', 'change'); await setVal('fpPreset', 'PMMA', 'change'); await setVal('fpRThick', 80);
  await page.clickEl('#fabRun'); await page.sleep(300);
  await setVal('fpSource', 'layout', 'change');
  const opts = await ev(`[...document.getElementById('fpLayer').options].map((o) => o.value + ':' + o.textContent).join(' | ')`);
  check('the Expose step offers all exposure layers or one of them (not the marker or device layers)', /^:all exposure layers \| 1\/0:.*\| 2\/0:/.test(opts) && !/200\/0|10\/0/.test(opts), opts);
  // the dose along the cut: left half (layer 1's pad) and right half (layer 2's pad)
  const halves = `(() => { const dm = ${F}.engine.state.resistStates[0].doseMaps[0], n = dm.length; let l = 0, r = 0; for (let i = 0; i < n; i++) { if (i < n / 2) l = Math.max(l, dm[i]); else r = Math.max(r, dm[i]); } return JSON.stringify([l, r]); })()`;
  const run = async (layer) => { await setVal('fabStep', 'expose', 'change'); await setVal('fpSource', 'layout', 'change'); await setVal('fpLayer', layer, 'change'); await setVal('fpScale', 1); await ev(`${F}._test.runStep()`); await page.sleep(300); const h = JSON.parse(await ev(halves)); const label = await ev(`document.getElementById('fabStatus').textContent`); return { h, label }; };
  const one = await run('1/0');
  check('layer 1 alone: its pad is exposed, layer 2\'s pad only gets the scattered background', one.h[0] > 40 && one.h[1] < 0.1 * one.h[0], `${one.h.map((v) => v.toFixed(1)).join(' / ')} · ${one.label}`);
  check('the step says which layer it wrote and keeps it in the recipe', await ev(`${F}.state.flow[1].params.layer === '1/0' && /1\\/0/.test(document.getElementById('fabFlow')?.textContent || document.getElementById('tab-fab').textContent)`));
  await ev(`document.getElementById('fabUndo').click()`); await page.sleep(400);
  const two = await run('2/0');
  check('layer 2 alone: the other pad', two.h[1] > 40 && two.h[0] < 0.1 * two.h[1], two.h.map((v) => v.toFixed(1)).join(' / '));
  await ev(`document.getElementById('fabUndo').click()`); await page.sleep(400);
  const all = await run('');
  check('all exposure layers: both pads, and no layer recorded in the step', all.h[0] > 40 && all.h[1] > 40 && await ev(`${F}.state.flow[1].params.layer === undefined`), all.h.map((v) => v.toFixed(1)).join(' / '));
  check('the overlap in layer 1 is not written twice here either', Math.abs(all.h[0] - one.h[0]) < 0.02 * one.h[0] && one.h[0] < 75, `${one.h[0].toFixed(1)} (a doubled overlap would be near 120)`);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G19 layers in Fab Studio, overlaps in the page') ? 1 : 0;
