// Gate G5 — Fab Studio engine (DESIGN.md §9).
//   Part 1 (Node): invariants of the ported engine — layer thicknesses, development against the
//            contrast curve, lift-off, undercut, layout-dose exposure.
//   Part 2 (headless Chrome): the ORIGINAL Micro and Nanofabrication Studio v2 replays the same
//            recipes (a copy of it with its internals exposed), and every voxel slice must hash
//            identically to the port — "PSF off → identical to standalone MNS v2".

import { check, section, summary, SIMS_DIR, REF_DIR } from './lib.js';
import { createFabEngine, autoVoxelNm } from '../src/core/fab/engine.js';
import { buildMesh } from '../src/core/fab/mesh.js';
import { M, MAT_NAMES } from '../src/core/fab/materials.js';
import { makeResist, remainingFraction } from '../src/core/physics/resist.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(OUT, { recursive: true });

// FNV-1a over a Uint8Array, as a hex string (same function runs in the page)
const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };

const SUB = { si: 200, ox: 50, poly: 0, met: 0, nmLat: 20, nmVert: 2, w: 600, d: 100, wfW: 900, wfD: 400 };
const spin = (extra = {}) => ({ type: 'spinresist', params: { thickness: 120, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 2, sidewall: 90, scum: 2, clearFrac: 0.5, devTime: 60, ...extra } });
const dev = (extra = {}) => ({ type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 2, clearFrac: 0.5, D100: 450, scum: 2, ...extra } });

const RECIPES = {
  'grating + liftoff': { substrate: SUB, steps: [spin(), { type: 'expose', params: { pattern: 'grating', dose: 600, pitch: 200, duty: 50, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0 } }, dev(), { type: 'deposit', params: { material: 'AU', thickness: 30, method: 'directional' } }, { type: 'liftoff', params: {} }] },
  'dots 3D + undercut develop': { substrate: SUB, steps: [spin({ sidewall: 80 }), { type: 'expose', params: { pattern: 'dots', dose: 700, pitch: 200, duty: 50, lineW: 100, dotPitch: 120, dotDiam: 70, dotSlice: 0 } }, dev({ sidewall: 80 }), { type: 'deposit', params: { material: 'CR', thickness: 20, method: 'conformal' } }] },
  'trench + RIE + wet etch': { substrate: { ...SUB, ox: 120 }, steps: [spin(), { type: 'expose', params: { pattern: 'iso_trench', dose: 800, pitch: 200, duty: 50, lineW: 160, dotPitch: 300, dotDiam: 80, dotSlice: 0 } }, dev(), { type: 'etch_rie', params: { target: 'SIO2', depth: 60, selectivity: 10 } }, { type: 'etch_wet', params: { target: 'SIO2', depth: 40 } }, { type: 'liftoff', params: {} }] },
  '2D flake + descum + SF6': { substrate: SUB, steps: [{ type: 'transfer_2d', params: { material: 'HBN_GRAPHENE_HBN', flakeSize: 300, layerThick: 4 } }, spin({ thickness: 80 }), { type: 'expose', params: { pattern: 'single', dose: 600, pitch: 200, duty: 50, lineW: 120, dotPitch: 300, dotDiam: 80, dotSlice: 0 } }, dev(), { type: 'descum', params: { time: 40, rate: 0.5, grSecPerML: 30 } }, { type: 'etch_sf6', params: { depth: 15 } }] },
  'custom mask shapes (write field)': { substrate: SUB, steps: [spin(), { type: 'expose', params: { pattern: 'custom', dose: 500, pitch: 200, duty: 50, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0, maskShapes: [{ type: 'rect', xNm: 200, yNm: 150, wNm: 200, hNm: 100, dose: 600 }, { type: 'circle', xNm: 500, yNm: 160, wNm: 120, hNm: 80, dose: 900 }] } }, dev(), { type: 'deposit', params: { material: 'AL', thickness: 25, method: 'directional' } }, { type: 'liftoff', params: {} }] },
  'negative resist (MEDUSA) + strip': { substrate: SUB, steps: [{ type: 'spinresist', params: { thickness: 100, type: 'negative', resist: 'MEDUSA', dose: 350, contrast: 10, D100: 300, darkErosion: 0.5, sidewall: 90, scum: 0.5, clearFrac: 0.5, devTime: 60 } }, { type: 'expose', params: { pattern: 'grating', dose: 400, pitch: 240, duty: 40, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0 } }, { type: 'develop', params: { targetResist: 'MEDUSA', developer: 'MIBK_IPA', sidewall: 90, contrast: 10, devTime: 60, darkErosion: 0.5, clearFrac: 0.5, D100: 300, scum: 0.5 } }, { type: 'etch_rie', params: { target: 'SIO2', depth: 30, selectivity: 5 } }, { type: 'strip', params: {} }] },
};

function runRecipe(recipe) {
  const eng = createFabEngine();
  const flow = eng.replay(recipe.substrate, recipe.steps);
  return { eng, flow, hashes: eng.state.grid.map(fnv) };
}

// ------------------------------------------------------------------
section('Engine invariants');
{
  const eng = createFabEngine();
  eng.buildSubstrate(SUB);
  const s = eng.state;
  check('substrate: W, H, D from nm and voxel sizes', s.W === 30 && s.D === 5 && s.H === 100 + 25 + 150, `${s.W} × ${s.H} × ${s.D}`);
  const col = eng.columnMaterials(0, 5);
  check('column: air / SiO₂ 50 nm / Si 200 nm', col.length === 3 && col[1].m === M.SIO2 && col[1].y1 - col[1].y0 === 25 && col[2].m === M.SI && col[2].y1 - col[2].y0 === 100, col.map((c) => `${MAT_NAMES[c.m]} ${(c.y1 - c.y0) * 2} nm`).join(' / '));
  eng.run('spinresist', spin().params);
  const c2 = eng.columnMaterials(0, 5);
  check('spin 120 nm PMMA sits on the oxide', c2[1].m === M.PMMA && (c2[1].y1 - c2[1].y0) * 2 === 120);
  // layout dose: a column-wise ramp, developed → remaining thickness follows resist.js
  const ramp = new Float32Array(s.W);
  for (let x = 0; x < s.W; x++) ramp[x] = 50 + x * 40;
  const r = eng.run('expose', { source: 'layout' }, { doseMaps: Array.from({ length: s.D }, () => ramp) });
  check('layout exposure runs with supplied dose maps', r.ok, r.msg);
  const onset = eng.onsetDose();
  const expCols = Array.from({ length: s.W }, (_, x) => eng.columnMaterials(0, x)[1].m === M.PMMA_EXP);
  check('columns at or above the onset dose are drawn exposed, others not', expCols.every((e, x) => e === ramp[x] >= onset), `onset ${onset.toFixed(1)} µC/cm²`);
  const d = eng.run('develop', dev().params);
  check('develop runs', d.ok, d.msg);
  const resist = makeResist({ D100: 450, gamma: 7, scumNm: 2, thicknessNm: 120 });
  let worst = 0;
  for (let x = 0; x < s.W; x++) {
    const left = eng.columnMaterials(0, x).filter((c) => c.m === M.PMMA).reduce((a, c) => a + (c.y1 - c.y0), 0) * 2;
    const want = Math.round(remainingFraction(resist, ramp[x]) * 60) * 2;   // rounded to voxels, as the engine does
    worst = Math.max(worst, Math.abs(left - Math.max(0, want - (ramp[x] <= resist.D0 ? 2 : 0))));   // dark erosion 2 nm/min · 1 min on untouched columns
  }
  check('developed thickness per column follows the contrast curve (resist.js), to one voxel', worst <= 2, `worst |Δ| ${worst} nm`);

  const g = runRecipe(RECIPES['grating + liftoff']);
  const top = g.eng.surfaceProfile(0);
  const au = Array.from({ length: g.eng.state.W }, (_, x) => g.eng.columnMaterials(0, x).some((c) => c.m === M.AU));
  check('grating + lift-off: Au stays only in the exposed lines (5 of 10 columns per period)', au.filter(Boolean).length === 15 && !g.eng.hasResist(), `${au.filter(Boolean).length} Au columns of 30`);
  check('flow entries all ok', g.flow.every((f) => f.ok), g.flow.map((f) => f.error).filter(Boolean).join('; '));

  const t = runRecipe(RECIPES['trench + RIE + wet etch']);
  const oxLeft = (x) => t.eng.columnMaterials(0, x).filter((c) => c.m === M.SIO2).reduce((a, c) => a + (c.y1 - c.y0), 0) * 2;
  check('RIE then wet etch: oxide thinned in the trench, undercut widens it by ≈ the wet depth', oxLeft(15) < 120 - 60 && oxLeft(10) < 120 && oxLeft(2) === 120, `oxide left: centre ${oxLeft(15)} nm, 100 nm off ${oxLeft(10)} nm, edge ${oxLeft(2)} nm`);

  const mesh = buildMesh(g.eng.state, 1);
  check('mesh of the lift-off result: quads with valid materials', mesh.n > 20 && mesh.n < 5000 && Array.from(mesh.mat).every((m) => m > 0 && m < 28), `${mesh.n} quads`);
  check('autoVoxelNm rounds up to round numbers: 10 µm/2000 → 5, 500 µm/40 000 → 15, 3 µm/2000 → 1.5, 44 µm/2000 → 25 nm', autoVoxelNm(10000, 2000) === 5 && autoVoxelNm(500000, 40000) === 15 && autoVoxelNm(3000, 2000) === 1.5 && autoVoxelNm(44000, 2000) === 25, `${autoVoxelNm(10000, 2000)}, ${autoVoxelNm(500000, 40000)}, ${autoVoxelNm(3000, 2000)}`);
}

// ------------------------------------------------------------------
section('Regression against the original Micro and Nanofabrication Studio v2 (headless Chrome)');
{
  const src = readFileSync(path.join(REF_DIR, 'Micro and nanofabrication studio v2.html'), 'utf8');
  const hook = `window.__mns={get grid(){return grid;},get W(){return W;},get H(){return H;},get D(){return D;},loadAndReplay,buildRecipeData,fnv:${fnv.toString()}};\n})();`;
  const i = src.lastIndexOf('})();');
  if (i < 0) throw new Error('could not find the end of the studio script');
  const patched = src.slice(0, i) + hook + src.slice(i + 5);
  const file = path.join(OUT, 'mns-harness.html');
  writeFileSync(file, patched.replace(/<script[^>]*katex[^>]*><\/script>/gi, ''));   // no CDN offline
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1200, height: 900 });
  try {
    await page.goto(pathToFileURL(file).href);
    await page.sleep(400);
    check('harness exposes the studio internals', await page.eval('!!(window.__mns && __mns.grid && __mns.grid.length)'));
    // Isotropic steps (wet etch, descum) are deliberately different since 2026-10-03: the studio peels
    // shells in the city-block metric, Fab Studio follows the geodesic-distance front (fmm.js, gate
    // g5i). Those recipes are compared up to the step before the first isotropic one.
    for (const [name0, recipe0] of Object.entries(RECIPES)) {
      const isoAt = recipe0.steps.findIndex((st) => st.type === 'etch_wet' || st.type === 'descum');
      const recipe = isoAt < 0 ? recipe0 : { ...recipe0, steps: recipe0.steps.slice(0, isoAt) };
      const name = isoAt < 0 ? name0 : `${name0} (up to the ${recipe0.steps[isoAt].type === 'descum' ? 'descum' : 'wet etch'})`;
      const ours = runRecipe(recipe);
      const theirs = await page.eval(`(() => { __mns.loadAndReplay(${JSON.stringify(recipe)}, false); return { W: __mns.W, H: __mns.H, D: __mns.D, hashes: __mns.grid.map(g => __mns.fnv(g)) }; })()`);
      const sameDims = theirs.W === ours.eng.state.W && theirs.H === ours.eng.state.H && theirs.D === ours.eng.state.D;
      const same = sameDims && theirs.hashes.length === ours.hashes.length && theirs.hashes.every((h, k) => h === ours.hashes[k]);
      if (!same && sameDims) {
        // find the first differing voxel for the report
        const z = theirs.hashes.findIndex((h, k) => h !== ours.hashes[k]);
        const theirSlice = await page.eval(`Array.from(__mns.grid[${z}])`);
        const mine = ours.eng.state.grid[z];
        let first = -1; for (let k = 0; k < mine.length; k++) if (mine[k] !== theirSlice[k]) { first = k; break; }
        const W = ours.eng.state.W;
        check(`${name}: identical voxels`, false, `slice ${z} differs first at x=${first % W}, y=${Math.floor(first / W)}: ours ${MAT_NAMES[mine[first]]}, theirs ${MAT_NAMES[theirSlice[first]]}`);
      } else check(`${name}: identical voxels (${ours.eng.state.W}×${ours.eng.state.H}×${ours.eng.state.D}, ${recipe.steps.length} steps)`, same, sameDims ? '' : `dims ours ${ours.eng.state.W}×${ours.eng.state.H}×${ours.eng.state.D} vs theirs ${theirs.W}×${theirs.H}×${theirs.D}`);
    }
    // a bigger 3D case, timing
    const big = { substrate: { ...SUB, w: 2000, d: 1000, nmLat: 10 }, steps: RECIPES['dots 3D + undercut develop'].steps };
    const t0 = performance.now();
    const ob = runRecipe(big);
    const ms = performance.now() - t0;
    const tb = await page.eval(`(() => { __mns.loadAndReplay(${JSON.stringify(big)}, false); return __mns.grid.map(g => __mns.fnv(g)); })()`);
    check(`200 × 275 × 100 voxels, 4 steps: identical, ${ms.toFixed(0)} ms in Node`, tb.length === ob.hashes.length && tb.every((h, k) => h === ob.hashes[k]));
  } finally { await page.close(); }
}

process.exitCode = summary('G5 fab engine') ? 1 : 0;
