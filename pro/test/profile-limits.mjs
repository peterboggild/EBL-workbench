// Where does the HTML version spend its time at its compromise limits? (DSW-PLUGIN-PLAN.md §3)
// Prints timings, asserts nothing. Runs the JS engines in Node (one thread, like one worker).
//   node test/profile-limits.mjs [gds] [tiles]
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { readGds } from '../src/core/gds/read.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { cellBBox } from '../src/core/geom/library.js';
import { SRC_ROOT } from './lib.js';

const gds = process.argv[2] || path.join(SRC_ROOT, 'test/fixtures/gds/ClewinTestpattern.gds');
const N = +process.argv[3] || 1;
const demo = demoProject();
const base = readGds(fs.readFileSync(gds), { merge: false }).library;
// N×N tiled copy of the layout (flat), 600 µm pitch: a chip-scale case
const sh = base.cells[base.top].shapes, pitch = 600000;
const lib = { ...base, cells: { ...base.cells, [base.top]: { ...base.cells[base.top], shapes: [] } } };
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const s of sh) lib.cells[base.top].shapes.push({ ...s, id: `${s.id}_${i}_${j}`, cx: s.cx + i * pitch, cy: s.cy + j * pitch, groupId: null });
const project = { library: lib, psf: demo.psf };
const bb = cellBBox(lib, lib.top);
console.log(`${path.basename(gds)} ×${N * N}: ${lib.cells[lib.top].shapes.length.toLocaleString()} shapes, ${((bb.x2 - bb.x1) / 1000).toFixed(0)} × ${((bb.y2 - bb.y1) / 1000).toFixed(0)} µm`);

const ms = (f) => { const t0 = performance.now(); const r = f(); return [performance.now() - t0, r]; };
const [tc, eng] = ms(() => createEngine(project));
console.log(`engine                     ${tc.toFixed(0)} ms   psf exact=${eng.exact}, h target ${(eng.hTarget / 1000).toFixed(2)} µm`);

const roi = bb;
const p = eng.prepare(roi);
console.log(`long-range grid            ${p.grid.nx} × ${p.grid.ny} cells of ${(p.grid.dx / 1000).toFixed(2)} µm (target ${(eng.hTarget / 1000).toFixed(2)})  ${p.grid.dx > eng.hTarget * 1.0001 ? '← CAPPED by maxCells 1800' : ''}`);

for (const n of [256, 512, 1024, 2048]) {
  const W = bb.x2 - bb.x1, H = bb.y2 - bb.y1, dx = Math.max(W, H) / n;
  const grid = { x0: bb.x1, y0: bb.y1, dx, nx: Math.ceil(W / dx), ny: Math.ceil(H / dx) };
  for (const field of ['delivered', 'longrange']) {
    const [t] = ms(() => eng.raster(grid, field));
    console.log(`raster ${String(n).padStart(4)} ${field.padEnd(10)}     ${t.toFixed(0).padStart(7)} ms   (${grid.nx} × ${grid.ny})`);
  }
}
const pts = [];
for (let k = 0; k < 401; k++) pts.push([bb.x1 + ((bb.x2 - bb.x1) * k) / 400, (bb.y1 + bb.y2) / 2]);
const [tp] = ms(() => eng.doseAt(pts, 'delivered'));
console.log(`cut-line 401 exact points  ${tp.toFixed(0)} ms`);
