// Gate G20 — Fab Studio "Transfer 2D material" as a flake (as before) or as a continuous film that covers
// the device area edge to edge (2026-11-20).
//   Part 1 (Node): the engine — full coverage in x and z, one connected sheet draped over electrodes,
//            the flake path unchanged, the hBN/graphene/hBN stack as three full films, a film patterned
//            by O₂ plasma through a resist mask.
//   Part 2 (headless Chrome): the step form (Form select, flake size hidden for a film), the step
//            headline, and the result on a layout sample.
import { check, section, summary, pageUrl } from './lib.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { M } from '../src/core/fab/materials.js';
import { FAB_SYSTEM_PROMPT as FAB_PROMPT } from '../src/core/ai/fabprompt.js';
import { launch } from './cdp.js';

const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
const SUB = { si: 200, ox: 50, poly: 0, met: 0, nmLat: 20, nmVert: 2, w: 600, d: 100, wfW: 900, wfD: 400 };
const spin = (extra = {}) => ({ type: 'spinresist', params: { thickness: 120, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 2, sidewall: 90, scum: 2, clearFrac: 0.5, devTime: 60, ...extra } });
const dev = () => ({ type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 2, clearFrac: 0.5, D100: 450, scum: 2 } });
const grating = (dose = 600) => ({ type: 'expose', params: { pattern: 'grating', dose, pitch: 200, duty: 50, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0 } });
const film = (material, layerThick = 1) => ({ type: 'transfer_2d', params: { material, flakeSize: 140, layerThick, form: 'film' } });

function run(sub, steps) { const eng = createFabEngine(); const flow = eng.replay(sub, steps); return { eng, s: eng.state, flow }; }
// columns (x, z) holding material m somewhere
function columnsWith(s, m) { let n = 0; for (let z = 0; z < s.D; z++) { const g = s.grid[z]; for (let x = 0; x < s.W; x++) { for (let y = 0; y < s.H; y++) if (g[y * s.W + x] === m) { n++; break; } } } return n; }
// 6-connected components of material m
function components(s, m) {
  const { W, H, D } = s, seen = new Uint8Array(W * H * D); let n = 0;
  for (let z = 0; z < D; z++) for (let i = 0; i < W * H; i++) {
    if (s.grid[z][i] !== m || seen[z * W * H + i]) continue;
    n++; const stack = [[z, i]]; seen[z * W * H + i] = 1;
    while (stack.length) {
      const [cz, ci] = stack.pop(), x = ci % W, y = (ci - x) / W;
      const nb = [[cz, x - 1, y], [cz, x + 1, y], [cz, x, y - 1], [cz, x, y + 1], [cz - 1, x, y], [cz + 1, x, y]];
      for (const [nz, nx, ny] of nb) {
        if (nz < 0 || nz >= D || nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const ni = ny * W + nx, k = nz * W * H + ni;
        if (!seen[k] && s.grid[nz][ni] === m) { seen[k] = 1; stack.push([nz, ni]); }
      }
    }
  }
  return n;
}

section('Engine: a continuous film');
{
  const { s, flow } = run(SUB, [film('GRAPHENE')]);
  const cols = s.W * s.D, gr = columnsWith(s, M.GRAPHENE);
  check('graphene film: every column of the sample, edge to edge in x and z', gr === cols, `${gr} / ${cols} columns`);
  check('the step message says it was a film', /continuous/i.test(flow[0]?.msg || ''), flow[0]?.msg);
  const flake = run(SUB, [{ type: 'transfer_2d', params: { material: 'GRAPHENE', flakeSize: 140, layerThick: 1 } }]);
  const fl = columnsWith(flake.s, M.GRAPHENE);
  check('a 140 nm flake still covers only its square (about 140/600 of the width)', fl > 0 && fl < 0.4 * cols, `${fl} / ${cols} columns`);
}
{
  // flake recipes are untouched: no form, form 'flake', and the old parameters give identical voxels
  const base = { material: 'HBN_GRAPHENE_HBN', flakeSize: 300, layerThick: 4 };
  const a = run(SUB, [{ type: 'transfer_2d', params: base }]).s.grid.map(fnv).join();
  const b = run(SUB, [{ type: 'transfer_2d', params: { ...base, form: 'flake' } }]).s.grid.map(fnv).join();
  check('form "flake" and no form give identical voxels (flake recipes replay as before)', a === b);
}
{
  // electrodes first (grating lift-off, 30 nm Au), then the film: one connected sheet over the steps
  const steps = [spin(), grating(), dev(), { type: 'deposit', params: { material: 'AU', thickness: 30, method: 'directional' } }, { type: 'liftoff', params: {} }, film('GRAPHENE')];
  const { s, flow } = run(SUB, steps);
  check('recipe ran', flow.every((f) => f.ok !== false), flow.map((f) => f.msg).join(' | '));
  const cols = s.W * s.D;
  check('film over electrodes: every column covered', columnsWith(s, M.GRAPHENE) === cols);
  const nComp = components(s, M.GRAPHENE);
  check('film over 30 nm electrodes is one connected sheet (drapes down the sides of the steps)', nComp === 1, `${nComp} piece(s)`);
  const fl = run(SUB, steps.slice(0, 5).concat([{ type: 'transfer_2d', params: { material: 'GRAPHENE', flakeSize: 400, layerThick: 1 } }]));
  check('(for comparison, a flake there breaks at every step edge: the flake is placed column by column)', components(fl.s, M.GRAPHENE) > 1, `${components(fl.s, M.GRAPHENE)} pieces`);
}
{
  const { s } = run(SUB, [film('HBN_GRAPHENE_HBN', 4)]);
  const cols = s.W * s.D;
  let order = 0;
  for (let z = 0; z < s.D; z++) for (let x = 0; x < s.W; x++) {
    const seq = []; for (let y = 0; y < s.H; y++) { const m = s.grid[z][y * s.W + x]; if (m !== M.AIR && seq[seq.length - 1] !== m) seq.push(m); }
    if (seq[0] === M.HBN && seq[1] === M.GRAPHENE && seq[2] === M.HBN) order++;
  }
  check('hBN/graphene/hBN film: every column reads hBN, graphene, hBN from the top', order === cols, `${order} / ${cols}`);
}
{
  // a film is patterned like a real CVD sheet: resist mask, O₂ plasma removes the open graphene
  const steps = [film('GRAPHENE'), spin({ thickness: 80 }), { type: 'expose', params: { pattern: 'single', dose: 600, pitch: 200, duty: 50, lineW: 200, dotPitch: 300, dotDiam: 80, dotSlice: 0 } }, dev(), { type: 'descum', params: { time: 40, rate: 0.5, grSecPerML: 30 } }, { type: 'strip', params: {} }];
  const { s, flow } = run(SUB, steps);
  check('recipe ran', flow.every((f) => f.ok !== false), flow.map((f) => f.msg).join(' | '));
  const cols = s.W * s.D, left = columnsWith(s, M.GRAPHENE);
  check('O₂ plasma through a 200 nm opening removes the film there and nowhere else', left < cols && left > 0.55 * cols, `${left} / ${cols} columns keep graphene`);
}

section('AI recipe words');
check('the recipe prompt offers form "flake" | "film"', /"form": "flake"\|"film"/.test(FAB_PROMPT || ''));

section('Browser: the step form');
const page = await launch({ width: 1600, height: 1100, strict: true });
const ev = (e) => page.eval(e);
const W = '__workbench', F = `${W}.fabTab`;
const setVal = (id, v, e = 'input') => ev(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.value = ${JSON.stringify(String(v))}; el.dispatchEvent(new Event(${JSON.stringify(e)})); })()`);
const um = (v) => v * 1000;
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  // a device area with two electrodes on layer 1
  await ev(`(() => { const p = JSON.parse(${W}.saveText()); const top = p.library.cells[p.library.top];
    const rect = (id, layer, x1, x2, y, dose) => ({ id, kind: 'rect', layer, cx: (x1 + x2) / 2, cy: 0, rot: 0, hw: (x2 - x1) / 2, hh: y, dose, writeDose: null, groupId: null });
    top.shapes = [rect('a', '1/0', 0, ${um(4)}, ${um(2)}, 100), rect('b', '1/0', ${um(8)}, ${um(12)}, ${um(2)}, 100), rect('dev', '200/0', ${um(-3)}, ${um(15)}, ${um(3)}, 0)];
    top.refs = []; p.writing = null; delete p.session; ${W}.openText(JSON.stringify(p), 'film.ebw.json'); })()`);
  await page.sleep(600);
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(400);
  await ev(`(() => { const e = document.getElementById('fabSource'); e.value = e.options[0].value; e.dispatchEvent(new Event('change')); })()`);
  await setVal('fabMode', '2d', 'change');
  await ev(`window.confirm = () => true`); await page.clickEl('#fabBuild'); await page.sleep(400);
  await setVal('fabStep', 'transfer_2d', 'change'); await page.sleep(100);
  check('the Transfer step has a Form select: flake or continuous film', await ev(`[...document.getElementById('fpTForm').options].map((o) => o.value).join() === 'flake,film'`));
  check('a new Transfer step starts as a flake, flake size visible', await ev(`document.getElementById('fpTForm').value === 'flake' && !document.getElementById('fpTSize').disabled && document.getElementById('fpTSizeBox').style.visibility !== 'hidden'`));
  await setVal('fpTForm', 'film', 'change');
  check('choosing the film hides the flake size and explains it', await ev(`document.getElementById('fpTSize').disabled && document.getElementById('fpTSizeBox').style.visibility === 'hidden' && /edge to edge/.test(document.getElementById('fpTNote').textContent)`));
  await ev(`${F}._test.runStep()`); await page.sleep(400);
  const res = JSON.parse(await ev(`(() => { const s = ${F}.engine.state; let n = 0; for (let z = 0; z < s.D; z++) for (let x = 0; x < s.W; x++) { for (let y = 0; y < s.H; y++) if (s.grid[z][y * s.W + x] === ${M.GRAPHENE}) { n++; break; } } return JSON.stringify({ n, cols: s.W * s.D, params: ${F}.state.flow[${F}.state.flow.length - 1].params }); })()`));
  check('the film covers the whole device area', res.n === res.cols, `${res.n} / ${res.cols}`);
  check('the step is stored with form "film"', res.params.form === 'film', JSON.stringify(res.params));
  check('the flow list says "continuous film"', /continuous film/.test(await ev(`document.getElementById('tab-fab').textContent`)));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G20 2D transfer: flake or continuous film') ? 1 : 0;
