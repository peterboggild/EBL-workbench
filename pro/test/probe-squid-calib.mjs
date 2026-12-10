// Probe: the width of the first Al wire after its lift-off (where the report's SEM measured it), for several
// EBL dose scales. node test/probe-squid-calib.mjs [scales…]
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const scales = process.argv.slice(2).map(Number).filter((x) => x > 0);
if (!scales.length) scales.push(1, 1.2, 1.4);
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
// flow, design width, budget (index into the 3D/2D budgets), report's measured width
const CASES = [['f4', 50, 0, 74.78], ['f1', 500, 0, 552.4], ['f2', 2000, 2, 2038]];
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(800);
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);
  for (const [id, wNm, budget, meas] of CASES) {
    const row = [];
    for (const k of scales) {
      const w = await ev(`(async () => {
        const T = __workbench.fabTab;
        await T._test.openFlow(${JSON.stringify(id)});
        const f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)});
        const n = f.recipe.steps.findIndex((s, i) => s.type === 'liftoff' && i > 7) + 1;      // through the first Al lift-off
        await T._test.replayAll(f.recipe.steps.slice(0, n).map((s) => ({ type: s.type, params: s.type === 'expose' ? { ...s.params, scale: ${k} } : s.params })));
        const E = T.engine, s = E.state, z = Math.floor(s.D / 2), g = s.grid[z];
        // columns holding Al (id 27), in slice 0 (3D: away from the arm; 2D: the cut crosses the wire)
        let n27 = 0, first = -1, last = -1;
        for (let x = 0; x < s.W; x++) { let al = false; for (let y = 0; y < s.H; y++) if (g[y * s.W + x] === 27) { al = true; break; } if (al) { n27++; if (first < 0) first = x; last = x; } }
        // 2D cut: only the wire (it lies in the first third of the cut); 3D: all Al in the slice
        return JSON.stringify({ n: n27, nm: s.nmLat, W: s.W, first, last });
      })()`);
      const o = JSON.parse(w);
      row.push(`×${k}: ${(o.n * o.nm).toFixed(0)} nm (${o.n} × ${o.nm} nm, cols ${o.first}–${o.last})`);
    }
    console.log(`${id} W ${wNm} nm, report ${meas} nm → ${row.join(' | ')}`);
  }
} finally { await page.close(); }
