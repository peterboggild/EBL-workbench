// Gate G5X — several Fab process flows per project (Peter, 2026-10-03: "different Fab process flows
// for different device areas, and even for the same"). Only the active flow is simulated; switching
// replays it and starts its undo history afresh; the project file keeps every flow; a flow whose
// device area was deleted is shown, never silently re-homed; an older single-recipe project opens
// as Flow 1.
//   EBW_HTML=path/to/build.html node test/g5x-flows.js   (default: the built Workbench)

import { check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HTML = process.env.EBW_HTML || path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1600, height: 1100 });
const W = '__workbench', F = `${W}.fabTab`;
const ev = (e) => page.eval(e);
const setVal = (id, v, evt = 'change') => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(evt)})); })()`);
const waitFor = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const tab = async (t) => { await page.clickEl(`#tabs button[data-tab="${t}"]`); await page.sleep(300); };
const flows = () => ev(`(() => { const f = ${W}.app.project.fab; return { n: f.flows.length, active: f.active, names: f.flows.map(x => x.name), steps: f.flows.map(x => (x.recipe && x.recipe.steps || []).length), opts: [...document.querySelectorAll('#fabFlowSel option')].map(o => o.textContent), sel: document.getElementById('fabFlowSel').value }; })()`);
const screen = () => ev(`(() => { const S = ${F}.state; return { types: S.flow.map(s => s.type + (s.ok ? '' : 'x')).join(), source: S.sample && S.sample.source, area: S.sample && S.sample.areaName, undo: !document.getElementById('fabUndo').disabled, hist: S.history.length, name: document.getElementById('fabFlowName').value, status: document.getElementById('fabStatus').textContent }; })()`);
const busyDone = () => waitFor(`!document.getElementById('fabFlowSel').disabled`);

try {
  await page.goto((process.env.EBW_URL || pathToFileURL(HTML).href) + '?fresh=1');
  await ev(`window.confirm = () => true`);
  await tab('fab');

  section('One flow, as before');
  await ev(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[0].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d'); await page.clickEl('#fabBuild');
  await setVal('fabStep', 'spinresist'); await ev(`${F}._test.runStep()`);
  await setVal('fabStep', 'expose'); await ev(`${F}._test.runStep()`);
  const areaName = (await screen()).area;
  let f = await flows();
  check('the list holds one flow, named, with its sample and step count', f.n === 1 && f.opts.length === 1 && /^Flow 1 · .+ · 2 steps$/.test(f.opts[0]), f.opts[0]);
  check('the flow name field shows it', (await screen()).name === 'Flow 1');
  check('the panel row fits (no sideways overflow)', await ev(`(() => { const r = document.getElementById('fabFlowSel').parentElement; return r.scrollWidth <= r.clientWidth + 1; })()`));
  const a = await screen();
  check('undo is available in Flow 1 after two steps', a.undo && a.hist === 2);

  section('New flow');
  await page.clickEl('#fabFlowNew'); await busyDone();
  f = await flows(); let s = await screen();
  check('New adds Flow 2 and makes it active', f.n === 2 && f.names[1] === 'Flow 2' && f.sel === f.active, JSON.stringify(f.names));
  check('Flow 2 starts empty, with no undo history', s.types === '' && !s.undo && s.hist === 0, JSON.stringify(s));
  check('Flow 1 kept its two steps', f.steps[0] === 2, JSON.stringify(f.steps));
  await setVal('fabSource', 'free'); await page.clickEl('#fabBuild');
  await setVal('fabStep', 'spinresist'); await ev(`${F}._test.runStep()`);
  f = await flows();
  check('Flow 2 now has its own sample and one step', f.steps[1] === 1 && (await screen()).source === 'free', JSON.stringify(f.steps));

  section('Switching replays the chosen flow');
  const id1 = (await ev(`${W}.app.project.fab.flows[0].id`)), id2 = (await ev(`${W}.app.project.fab.flows[1].id`));
  await setVal('fabFlowSel', id1); await busyDone();
  s = await screen();
  check('Flow 1 comes back: its area and both steps, run', s.types === 'spinresist,expose' && s.source === 'area' && s.area === areaName, JSON.stringify(s));
  check('its undo history starts afresh (Ctrl+Z cannot reach the other flow)', !s.undo && s.hist === 0);
  await setVal('fabFlowSel', id2); await busyDone();
  s = await screen();
  check('Flow 2 comes back: free sample, one step', s.types === 'spinresist' && s.source === 'free', JSON.stringify(s));

  section('Duplicate and rename');
  await page.clickEl('#fabFlowDup'); await page.sleep(200);
  f = await flows(); s = await screen();
  check('Duplicate inserts "Flow 2 copy" after it and makes it active', f.n === 3 && f.names[2] === 'Flow 2 copy' && f.active === (await ev(`${W}.app.project.fab.flows[2].id`)), JSON.stringify(f.names));
  check('the copy has the same steps and needs no replay', f.steps[2] === 1 && s.types === 'spinresist');
  await ev(`(() => { const e = document.getElementById('fabFlowName'); e.value = 'Variant B'; e.dispatchEvent(new Event('change')); })()`);
  f = await flows();
  check('renaming changes the list', f.names[2] === 'Variant B' && /^Variant B · free sample · 1 step$/.test(f.opts[2]), f.opts[2]);
  await setVal('fabStep', 'expose'); await ev(`${F}._test.runStep()`);
  f = await flows();
  check('a step in the copy leaves the original alone', f.steps[1] === 1 && f.steps[2] === 2, JSON.stringify(f.steps));

  section('Save → New → Open keeps every flow');
  const text = await ev(`${W}.saveText()`);
  const o = JSON.parse(text);
  check('the file holds three flows and which one is active', o.fab && o.fab.flows.length === 3 && o.fab.active === o.fab.flows[2].id, JSON.stringify(o.fab.flows.map(x => x.name)));
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(500);
  await ev(`${W}.openText(${JSON.stringify(text)}, 'flows.ebw.json')`); await page.sleep(500);
  await tab('exposure'); await tab('fab'); await busyDone(); await page.sleep(1500);
  f = await flows(); s = await screen();
  check('three flows, same names, Variant B active and replayed', f.n === 3 && f.names.join() === 'Flow 1,Flow 2,Variant B' && s.name === 'Variant B' && s.types === 'spinresist,expose', JSON.stringify({ f, s }));

  section('Delete');
  await page.clickEl('#fabFlowDel'); await busyDone();
  f = await flows(); s = await screen();
  check('deleting the active flow removes it and opens its neighbour', f.n === 2 && f.names.join() === 'Flow 1,Flow 2' && s.name === 'Flow 2' && s.types === 'spinresist', JSON.stringify({ names: f.names, s }));

  section('A flow whose device area was deleted');
  await ev(`(() => { const lib = ${W}.app.project.library, dev = new Set(lib.layers.filter(l => l.purpose === 'device').map(l => l.key)); const top = lib.cells[lib.top]; top.shapes = top.shapes.filter(sh => !dev.has(sh.layer)); ${W}.app.onChange(); })()`);
  await tab('exposure'); await tab('fab');
  f = await flows();
  check('the list marks it', /area deleted/.test(f.opts[0]), f.opts[0]);
  const before = await ev(`JSON.stringify(${W}.app.project.fab.flows[0].recipe)`);
  await setVal('fabFlowSel', id1); await busyDone();
  s = await screen();
  check('opening it says so and does not replay it', /no longer exists/.test(s.status) && s.types === '', s.status.slice(0, 120));
  check('its recipe is kept untouched', (await ev(`JSON.stringify(${W}.app.project.fab.flows[0].recipe)`)) === before);

  section('An older single-recipe project opens as Flow 1');
  await ev(`(() => { const p = JSON.parse(${JSON.stringify(text)}); p.fab = p.fab.flows[1].recipe; window.__old = JSON.stringify(p); })()`);
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(500);
  await ev(`${W}.openText(window.__old, 'old.ebw.json')`); await page.sleep(500);
  await tab('exposure'); await tab('fab'); await busyDone(); await page.sleep(1000);
  f = await flows(); s = await screen();
  check('one flow, "Flow 1", replayed', f.n === 1 && f.names[0] === 'Flow 1' && s.types === 'spinresist', JSON.stringify({ f, s }));

  check('no console errors during the run', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('gate ran without throwing', false, e.stack || String(e));
} finally {
  await page.close?.();
}
process.exitCode = summary('G5X Fab flows') ? 1 : 0;
