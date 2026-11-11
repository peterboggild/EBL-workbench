// recoverArrays on a GDS: how far it compresses, and that the design is unchanged (designed-dose raster).
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { recoverArrays } from '../src/core/geom/rehier.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const r = recoverArrays(lib);
console.log(JSON.stringify(r.stats));
const psf = demoProject().psf;
const e0 = createEngine({ library: lib, psf }), e1 = createEngine({ library: r.library, psf });
const b = e0.bbox, n = 1500, grid = { x0: b.x1, y0: b.y1, dx: Math.max(b.x2 - b.x1, b.y2 - b.y1) / n, nx: n, ny: n };
let t = Date.now(); const a = e0.raster(grid, 'designed'); const ta = Date.now() - t;
t = Date.now(); const c = e1.raster(grid, 'designed'); const tc = Date.now() - t;
let d = 0, s = 0; for (let k = 0; k < a.length; k++) { d = Math.max(d, Math.abs(a[k] - c[k])); s += a[k]; }
console.log(`designed raster ${n}x${n}: max |diff| ${d.toExponential(2)} (sum ${s.toFixed(0)}), flat ${ta} ms, recovered ${tc} ms`);
const dims = new Map();
for (const ref of r.library.cells[r.library.top].refs) { if (!ref.cell.startsWith('RA_')) continue; const k = `${ref.cell} ${ref.cols}x${ref.rows}`; dims.set(k, (dims.get(k) || 0) + 1); }
console.log([...dims].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${n} x ${k}`).join('\n'));
