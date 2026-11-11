// Dose-map cost on a large GDS, in Node with the engine itself (no browser): engine set-up, and a
// raster of each field at the Exposure tab's grid for several zooms. Also the cost of handing the
// project to the worker (structured clone).
//   node test/probe-exposure-node.mjs "<file.gds>" [cx cy in µm]
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { cellBBox } from '../src/core/geom/library.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const project = { ...demoProject(), library: lib, writing: null };
let t = performance.now(); structuredClone({ library: lib, psf: project.psf }); console.log(`structured clone of the project: ${(performance.now() - t).toFixed(0)} ms`);
t = performance.now(); const e = createEngine(project); console.log(`createEngine: ${(performance.now() - t).toFixed(0)} ms`);
const bb = cellBBox(lib, lib.top), W = 1214, H = 498;          // the tab's canvas, step 2 → 607 × 249 cells
const cx = process.argv[3] ? +process.argv[3] * 1000 : (bb.x1 + bb.x2) / 2, cy = process.argv[4] ? +process.argv[4] * 1000 : (bb.y1 + bb.y2) / 2;
const sFit = Math.max((bb.x2 - bb.x1) * 1.24 / W, (bb.y2 - bb.y1) * 1.24 / H);
for (const z of [1, 4, 16, 64, 256]) {
  const s = sFit / z * 2, nx = 607, ny = 249, grid = { x0: cx - nx * s / 2, y0: cy - ny * s / 2, dx: s, nx, ny };
  const row = [];
  for (const f of ['longrange', 'designed', 'delivered']) { t = performance.now(); e.raster(grid, f); row.push(`${f} ${(performance.now() - t).toFixed(0)} ms`); }
  t = performance.now(); e.raster(grid, 'delivered'); row.push(`delivered again ${(performance.now() - t).toFixed(0)} ms`);
  console.log(`zoom x${z} (${(s / 1000).toPrecision(3)} µm cells): ${row.join(' · ')}`);
}
