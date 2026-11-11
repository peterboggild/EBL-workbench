// Gate G1C — copy, cut and paste in Pattern Studio (2026-10-05), with the real Ctrl+C / Ctrl+X / Ctrl+V keys
// over CDP: paste lands in place on the ACTIVE layer (cut + pick a layer + paste = move to that layer),
// fused groups stay fused with new ids, undo takes a paste back; Show all / Hide all tick every layer.
import { pageUrl } from './lib.js';
import { check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const T = '__workbench.editor._test', E = '__workbench.editor', L = '__workbench.app.project.library';
const CTRL = 2;
const ctrl = (k) => page.key(k, { code: 'Key' + k.toUpperCase(), modifiers: CTRL, keyCode: k.toUpperCase().charCodeAt(0) });
const setActive = (key) => ev(`(() => { const i = ${L}.layers.findIndex((l) => l.key === ${JSON.stringify(key)}); document.querySelectorAll('#layerList .item')[i].querySelector('input[type=radio]').click(); })()`);
const select = (ids) => ev(`(() => { ${E}.state.selection = new Set(${JSON.stringify(ids)}); })()`);
try {
  await page.goto(pageUrl('?fresh=1'));
  await page.clickEl('#layoutCanvas');                     // focus on the canvas, not a field
  const pick = await ev(`(() => { const s = ${T}.shapes().filter((q) => q.layer === '1/0' && !q.groupId).slice(0, 2); return s.map((q) => ({ id: q.id, cx: q.cx, cy: q.cy, kind: q.kind })); })()`);
  check('the demo has shapes on 1/0 to work with', pick.length === 2, JSON.stringify(pick));
  const n0 = await ev(`${T}.shapes().length`);

  section('Copy and paste in place onto another layer');
  await select(pick.map((p) => p.id));
  await ctrl('c');
  await setActive('2/0');
  await ctrl('v');
  const after = await ev(`(() => { const sel = [...${E}.state.selection]; return { n: ${T}.shapes().length, sel: sel.map((id) => ${T}.shapes().find((s) => s.id === id)).map((s) => s && ({ layer: s.layer, cx: s.cx, cy: s.cy })) }; })()`);
  check('paste adds the copies, selected, on the active layer, at the same place', after.n === n0 + 2 && after.sel.length === 2 && after.sel.every((s, i) => s && s.layer === '2/0' && s.cx === pick[i].cx && s.cy === pick[i].cy), JSON.stringify(after));
  check('the originals are still on 1/0', (await ev(`${JSON.stringify(pick.map((p) => p.id))}.every((id) => ${T}.shapes().find((s) => s.id === id)?.layer === '1/0')`)));
  await ctrl('z');
  check('Ctrl+Z takes the paste back', (await ev(`${T}.shapes().length`)) === n0);

  section('Cut, pick a layer, paste = move to that layer');
  await setActive('1/0');
  await select(pick.map((p) => p.id));
  await ctrl('x');
  check('cut removes them', (await ev(`${T}.shapes().length`)) === n0 - 2);
  await setActive('2/0');
  await ctrl('v');
  const moved = await ev(`${T}.shapes().filter((s) => s.layer === '2/0' && ${JSON.stringify(pick.map((p) => [p.cx, p.cy]))}.some(([x, y]) => s.cx === x && s.cy === y)).length`);
  check('pasted on 2/0 where they were', moved === 2 && (await ev(`${T}.shapes().length`)) === n0, `${moved} on 2/0`);

  section('Fused groups stay fused, with a new group');
  await ev(`(() => { const s = ${T}.shapes().filter((q) => !q.groupId).slice(0, 2); s.forEach((q) => { q.groupId = 'gtest'; }); })()`);
  const g = await ev(`(() => { const s = ${T}.shapes().find((q) => q.groupId); if (!s) return null; const m = ${T}.shapes().filter((q) => q.groupId === s.groupId); return { g: s.groupId, ids: m.map((q) => q.id) }; })()`);
  if (g) {
    await select(g.ids); await ctrl('c'); await ctrl('v');
    const pg = await ev(`[...new Set([...${E}.state.selection].map((id) => ${T}.shapes().find((s) => s.id === id).groupId))]`);
    check('the pasted group shares one new group id', pg.length === 1 && pg[0] && pg[0] !== g.g, JSON.stringify(pg));
  } else console.log('   (no fused group in the demo: skipped)');

  section('Nothing selected; typing in a field');
  await select([]);
  const n1 = await ev(`${T}.shapes().length`);
  await ctrl('x');
  check('cut with nothing selected changes nothing', (await ev(`${T}.shapes().length`)) === n1);
  await ev(`document.getElementById('nominalDose').focus()`);
  await ctrl('v');
  check('Ctrl+V in a text field does not paste shapes', (await ev(`${T}.shapes().length`)) === n1);
  await ev(`document.activeElement.blur()`);

  section('Show all / Hide all');
  await page.clickEl('#layerHideAll');
  check('Hide all unticks every layer', await ev(`${L}.layers.every((l) => !l.visible) && [...document.querySelectorAll('#layerList .vis')].every((c) => !c.checked)`));
  await page.clickEl('#layerShowAll');
  check('Show all ticks every layer', await ev(`${L}.layers.every((l) => l.visible) && [...document.querySelectorAll('#layerList .vis')].every((c) => c.checked)`));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G1C clipboard') ? 1 : 0;
