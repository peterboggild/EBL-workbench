// Probe: replay flow <id> up to step <n> and print stacks and the dose maps of the resists present.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const [id, n] = [process.argv[2] || 'f3', +(process.argv[3] || 12)];
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(800);
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);
  await ev(`(async () => { const T = __workbench.fabTab; await T._test.openFlow(${JSON.stringify(id)}); const f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)}); await T._test.replayAll(f.recipe.steps.slice(0, ${n}).map((x) => ({ type: x.type, params: x.type === "expose" ? { ...x.params, scale: ${+(process.env.SCALE || 1)} } : x.params }))); })()`);
  await page.sleep(1000);
  const out = JSON.parse(await ev(`(() => { const T = __workbench.fabTab, E = T.engine, s = E.state;
    const stackAt = (z, x) => E.columnMaterials(z, x).filter((c) => c.m !== 0).map((c) => c.m + ':' + Math.round((c.y1 - c.y0) * s.nmVert * 10) / 10).join(' ');
    const segs = (z) => { const out = []; let cur = null; for (let x = 0; x < s.W; x++) { const k = stackAt(z, x); if (!cur || cur.k !== k) { cur = { k, x0: x * s.nmLat, x1: (x + 1) * s.nmLat }; out.push(cur); } else cur.x1 = (x + 1) * s.nmLat; } return out.map((c) => Math.round(c.x0) + '–' + Math.round(c.x1) + ' nm: ' + c.k); };
    const rs = s.resistStates.map((r) => { const dm = r.doseMaps && r.doseMaps[Math.floor(s.D / 2)]; let mx = 0, mn = 1e9; if (dm) for (const v of dm) { mx = Math.max(mx, v); mn = Math.min(mn, v); } return r.name + ' D100 ' + r.devParams.D100 + ' γ ' + r.devParams.contrast + ' dose ' + mn.toFixed(1) + '..' + mx.toFixed(1); });
    const steps = T.state.flow.map((x, i) => (x.ok === false ? 'X ' : '  ') + (i + 1) + ' ' + x.type + ' ' + JSON.stringify(x.params).slice(0, ${process.env.FULL ? 2000 : 160}) + ' ' + (x.error || ''));
    return JSON.stringify({ steps, rs, segs: segs(Math.floor(s.D / 2)), status: document.getElementById('fabStatus').textContent });
  })()`));
  for (const l of out.steps) console.log(l);
  console.log(out.rs.join('\n')); console.log(out.status);
  for (const g of out.segs) console.log('  ' + g);
} finally { await page.close(); }
