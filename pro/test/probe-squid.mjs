// Probe (not a gate): open the SQUID example project, replay its flows, print each step's outcome and the
// final material stacks along the cross-section (segments of identical columns).
//   node test/probe-squid.mjs [f1 f2 ...]
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';

const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const only = process.argv.slice(2);
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`);
  await page.sleep(800);
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);
  const ids = JSON.parse(await ev(`JSON.stringify(__workbench.fabTab._test.fabStore().flows.map((f) => f.id))`));
  for (const id of ids) {
    if (only.length && !only.includes(id)) continue;
    const t0 = Date.now();
    await ev(`(async () => { await __workbench.fabTab._test.openFlow(${JSON.stringify(id)}); })()`);
    // wait until the replay has finished (the flow has as many entries as the recipe has steps)
    for (let k = 0; k < 600; k++) {
      const done = await ev(`(() => { const T = __workbench.fabTab, f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)}); return T.state.flow.length === f.recipe.steps.length && !document.getElementById('fabStatus').textContent.startsWith('Replaying'); })()`);
      if (done) break; await page.sleep(500);
    }
    const out = JSON.parse(await ev(`(() => {
      const T = __workbench.fabTab, E = T.engine, s = E.state, f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)});
      const names = ${JSON.stringify(null)};
      const { MAT_NAMES } = { MAT_NAMES: null };
      const steps = T.state.flow.map((x, i) => (x.ok === false ? '✗ ' : '  ') + (i + 1) + ' ' + x.type + ': ' + (x.error || x.msg || '').slice(0, 220));
      const stackAt = (z, x) => E.columnMaterials(z, x).filter((c) => c.m !== 0).map((c) => c.m + ':' + Math.round((c.y1 - c.y0) * s.nmVert * 10) / 10).join(' ');
      const segs = (z) => { const out = []; let cur = null; for (let x = 0; x < s.W; x++) { const k = stackAt(z, x); if (!cur || cur.k !== k) { cur = { k, x0: x * s.nmLat, x1: (x + 1) * s.nmLat }; out.push(cur); } else cur.x1 = (x + 1) * s.nmLat; } return out.map((c) => Math.round(c.x0) + '–' + Math.round(c.x1) + ' nm: ' + c.k); };
      const zs = s.D > 1 ? [0, Math.floor(s.D / 2), s.D - 1] : [0];
      return JSON.stringify({ name: f.name, W: s.W, H: s.H, D: s.D, nmLat: s.nmLat, nmVert: s.nmVert, steps, slices: zs.map((z) => ({ z, segs: segs(z) })) });
    })()`));
    console.log(`\n=== ${id} ${out.name}  (${out.W}×${out.H}×${out.D}, ${out.nmLat}×${out.nmVert} nm, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    for (const l of out.steps) console.log(l);
    for (const sl of out.slices) { console.log(` slice z=${sl.z}:`); for (const g of sl.segs) console.log('   ' + g); }
  }
  console.log('\nconsole errors:', page.consoleErrors.slice(0, 5).join(' | ') || 'none');
} finally { await page.close(); }
