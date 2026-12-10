// Gate G17 — Fab Studio 3D view with "transparent" resist over a 2D flake (2026-11-17). The see-through
// resist is drawn in tiles, and so is the layer under it; laid out from different origins they overlapped
// partly and the painter's sort drew bare patches of the flake over the resist, a grid that was not in the
// sample. The mesh now merges on one common grid and stacked horizontal faces sort by height.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, check, section, summary, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { buildMesh } from '../src/core/fab/mesh.js';
import { isResist } from '../src/core/fab/materials.js';

const ex = JSON.parse(fs.readFileSync(path.join(SRC_ROOT, 'modules', 'fet-2d', 'examples', 'two-terminal.json'), 'utf8'));
const spin = ex.steps.find((s) => s.type === 'spinresist'); spin.params.thickness = 84;
const rec = { substrate: { ...ex.substrate, nmLat: 50, nmVert: 4, w: 15100, d: 7500, wfW: 15100, wfD: 7500 }, steps: [{ type: 'transfer_2d', params: { material: 'GRAPHENE', flakeSize: 14000, layerThick: 4 } }, spin] };

section('The mesh');
{
  const e = createFabEngine(); e.replay(rec.substrate, rec.steps);
  const mesh = buildMesh(e.state, 1, (m) => (isResist(m) ? 0.64 : 1), 1), T = mesh.tile;
  let across = 0;
  for (let i = 0; i < mesh.n; i++) { if (mesh.typ[i] >= 2) continue; const o = i * 12, x0 = mesh.pos[o], x1 = mesh.pos[o + 3], z0 = mesh.pos[o + 2], z1 = mesh.pos[o + 8]; if (Math.floor(x0 / T) !== Math.floor((x1 - 1e-3) / T) || Math.floor(z0 / T) !== Math.floor((z1 - 1e-3) / T)) across++; }
  check('every horizontal face lies inside one tile of the common grid', T === 8 && across === 0, `${across} faces cross a tile line, ${mesh.n} faces`);
}

const page = await launch({ width: 1700, height: 1000, strict: true });
const ev = (e) => page.eval(e);
try {
  section('The view');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(400);
  await ev(`__workbench.fabTab._test.loadRecipe(${JSON.stringify(rec)})`);
  for (let k = 0; k < 60; k++) { await page.sleep(250); if (await ev(`__workbench.fabTab.state.flow.length === 2`)) break; }
  await page.clickEl('#fabView3D'); await page.sleep(600);
  await ev(`(() => { const c = document.getElementById('fabTransp'); if (!c.checked) c.click(); })()`); await page.sleep(1000);
  // in the middle third of the 3D canvas (all flake under resist): how many pixels are bare graphene grey?
  const r = JSON.parse(await ev(`(() => { const c = [...document.querySelectorAll('#tab-fab canvas')].filter((q) => q.getBoundingClientRect().width > 300).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data; let grey = 0, pink = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; if (d[i + 3] < 200) continue; const R = d[i], G = d[i + 1], B = d[i + 2]; if (R > 175 && R - B > 30) pink++; else if (Math.abs(R - B) < 14 && R > 90 && R < 150) grey++; }
    return JSON.stringify({ grey, pink }); })()`));
  check('graphene under see-through resist: an even tint, no bare patches of graphene (the grid is gone)', r.pink > 2000 && r.grey < 0.02 * r.pink, JSON.stringify(r));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G17 3D see-through') ? 1 : 0;
