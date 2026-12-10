// Probe (Peter, 2026-12-10: "fracture removed all structures", SQUID project): replay a Fab Studio flow, then
// Fracture & correct + Use as writing data in the Exposure tab, replay the same flow again, and compare the
// final cross-section (materials across the middle slice). argv[2] flow id (default: the first flow), argv[3] method.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const method = process.argv[3] || 'fracLR';
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
const replay = async (id) => {
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(800);
  await ev(`(async () => { const T = __workbench.fabTab; await T._test.openFlow(${JSON.stringify(id)}); const f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)}); await T._test.replayAll(f.recipe.steps.map((x) => ({ type: x.type, params: x.params }))); })()`);
  await page.sleep(1000);
  return JSON.parse(await ev(`(() => { const T = __workbench.fabTab, E = T.engine, s = E.state, z = Math.floor(s.D / 2);
    const mats = {}; for (let x = 0; x < s.W; x++) for (const c of E.columnMaterials(z, x)) if (c.m !== 0) mats[c.m] = (mats[c.m] || 0) + (c.y1 - c.y0);
    const steps = T.state.flow.map((x, i) => (x.ok === false ? 'X ' : '  ') + (i + 1) + ' ' + x.type + ' ' + (x.error || '')).filter((l) => l.startsWith('X'));
    return JSON.stringify({ mats, failed: steps, status: document.getElementById('fabStatus').textContent });
  })()`));
};
try {
  await page.goto(process.env.EBW_BASE ? process.env.EBW_BASE + '/EBL%20Workbench.html?fresh=1' : pageUrl('?fresh=1')); await ev('window.confirm = () => true'); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(1500);
  const flows = JSON.parse(await ev(`JSON.stringify(__workbench.fabTab._test.fabStore().flows.map((f) => [f.id, f.name]))`));
  const id = process.argv[2] || flows[0][0];
  console.log('flow:', id, flows.find((f) => f[0] === id)?.[1]);
  const before = await replay(id);
  console.log('before:', JSON.stringify(before));
  await ev(`__workbench.app.showTab('exposure')`); await page.sleep(1500);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = ${JSON.stringify(method)}; e.dispatchEvent(new Event('change')); })()`);
  await ev(`document.getElementById('exFrRun').click()`);
  for (let k = 0; k < 900; k++) { await page.sleep(1000); if (!(await ev(`document.getElementById('exFrRun').disabled`))) break; }
  await ev(`document.getElementById('exFrApply').click()`); await page.sleep(1500);
  const after = await replay(id);
  console.log('after :', JSON.stringify(after));
  if (process.env.SHOTS) await page.screenshot(process.env.SHOTS + '/frac-fab-after.png');
  console.log('console errors:', page.consoleErrors.slice(0, 3).join(' | ') || 'none');
} finally { await page.close(); }
