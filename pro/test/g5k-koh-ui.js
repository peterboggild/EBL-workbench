// Gate G5K — KOH and the wafer orientation in the page (2026-10-03). A free sample with a Si₃N₄
// hard mask opened over a 300 nm trench, then KOH; the wafer's orientation is project-wide, changing
// it replays a flow that has a KOH step, the sample's crystal directions are named, and the wafer
// is saved with the project.
//   EBW_HTML=path/to/build.html node test/g5k-koh-ui.js   (default: the built Workbench)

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
const setVal = (id, v, evt = 'change') => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event(${JSON.stringify(evt)})); })()`);
const waitFor = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const tab = async (t) => { await page.clickEl(`#tabs button[data-tab="${t}"]`); await page.sleep(300); };
const step = async (type, fields = {}) => {
  await setVal('fabStep', type);
  for (const [id, v] of Object.entries(fields)) await setVal(id, v);
  await ev(`${F}._test.runStep()`);
  return ev(`document.getElementById('fabStatus').textContent`);
};
// etched silicon voxels in the middle slice, and the deepest point below the original Si top
const pit = () => ev(`(() => { const s = ${F}.engine.state, g = s.grid[Math.floor(s.D / 2)], top = s.H - Math.round(400 / s.nmVert); let n = 0, deep = 0;
  for (let y = top; y < s.H; y++) for (let x = 0; x < s.W; x++) if (g[y * s.W + x] === 0) { n++; deep = Math.max(deep, (y + 1 - top) * s.nmVert); }
  let uc = 0; const mid = Math.floor(s.W / 2); return { n, deep }; })()`);

try {
  await page.goto((process.env.EBW_URL || pathToFileURL(HTML).href) + '?fresh=1');
  await ev(`window.confirm = () => true`);
  await tab('fab');

  section('Wafer controls');
  check('the substrate panel has the wafer: surface, flat, angle, and a line naming the sample’s crystal directions', await ev(`!!(document.getElementById('fabWSurf') && document.getElementById('fabWFlat') && document.getElementById('fabWRot'))`) && /\(100\) wafer.*\[1 1 0\]/.test(await ev(`document.getElementById('fabWInfo').textContent`)), await ev(`document.getElementById('fabWInfo').textContent`));
  await setVal('fabWSurf', '110');
  const flats110 = await ev(`[...document.getElementById('fabWFlat').options].map(o => o.value).join()`);
  check('choosing (110) offers that surface’s flats', flats110 === '1-12,1-10,001,1-11', flats110);
  await setVal('fabWSurf', '100');
  check('back on (100), flat [110] by default', (await ev(`document.getElementById('fabWFlat').value`)) === '110');

  section('A KOH flow on a free sample');
  await setVal('fabSource', 'free'); await setVal('fabFreeW', 1000); await setVal('fabFreeD', 20); await setVal('fabNmLat', 10); await setVal('fabNmVert', 2);
  await setVal('fabSi', 400); await setVal('fabOx', 0); await setVal('fabHead', 200);
  await page.clickEl('#fabBuild');
  await step('deposit', { fpMat: 'SI3N4', fpThick: 20, fpMethod: 'directional' });
  await step('spinresist', { fpPreset: 'PMMA', fpRThick: 100 });
  await step('expose', { fpSource: 'pattern', fpPattern: 'iso_trench', fpLineW: 300, fpDose: 900 });
  await step('develop', {});
  await step('etch_rie', { fpETarget: 'SI3N4', fpEDepth: 20, fpESel: 10 });
  await step('strip', {});
  await setVal('fabStep', 'etch_koh');
  await setVal('fpKConc', 30); await setVal('fpKTemp', 70); await setVal('fpKTime', 30);
  const hint = await ev(`document.getElementById('fpKHint').textContent`);
  check('the KOH form shows the rates it will use and the depth it reaches', /\(100\) 0\.80.*\(111\) 0\.01 µm\/min.*399 nm/.test(hint), hint.slice(0, 160));
  await ev(`${F}._test.runStep()`);
  const msg = await ev(`document.getElementById('fabStatus').textContent`);
  const dsw = (await ev(`${W}.backend`)) === 'dsw';
  if (dsw) check('DSW build: the native core ran the KOH step', (await ev(`${F}.state.kohNative || 0`)) === 1, `native KOH steps: ${await ev(`${F}.state.kohNative || 0`)}`);
  const a = await pit();
  check('KOH runs and reports its rates', /KOH 30 %, 70 °C, 30 s on \(100\) Si/.test(msg), msg.slice(0, 120));
  check('a 300 nm opening along <110> on (100) gives the self-limited V: about 212 nm deep', Math.abs(a.deep - 212) <= 20, `${a.deep} nm deep, ${a.n} voxels`);
  check('the flow card says what the step did', /30 % KOH, 70 °C, 30 s: \(100\) 39\d nm, anisotropic/.test(await ev(`document.getElementById('fabFlow').textContent`)));

  section('Changing the wafer replays the flow');
  await setVal('fabWRot', 45);
  await waitFor(`/Replayed/.test(document.getElementById('fabStatus').textContent)`, 60000);
  const b = await pit();
  if (dsw) check('DSW build: the replay ran its KOH step natively too', (await ev(`${F}.state.kohNative || 0`)) === 2, `native KOH steps: ${await ev(`${F}.state.kohNative || 0`)}`);
  check('rotating the wafer 45° (sample now along <100>) replays: vertical {100} walls, a much wider and deeper cut', b.n > 2 * a.n && b.deep > 380, `${b.deep} nm deep, ${b.n} voxels (was ${a.n})`);
  check('the info line follows: the cut now runs along <100>', /\[0 1 0\]|\[1 0 0\]/.test(await ev(`document.getElementById('fabWInfo').textContent`)), await ev(`document.getElementById('fabWInfo').textContent`));
  const proj = JSON.parse(await ev(`JSON.stringify(${W}.app.project.fab)`));
  check('the wafer is stored once for the project, and in the flow’s recipe', proj.wafer && proj.wafer.rot === 45 && proj.flows[0].recipe.substrate.wafer.rot === 45, JSON.stringify(proj.wafer));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
} finally { await page.close(); }
process.exitCode = summary('G5K KOH and wafer in the page') ? 1 : 0;
