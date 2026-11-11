// Does Fab Studio's device-area sample see the shapes under the area? Heavy pattern, a device area
// over the L-shape array: designed coverage and delivered dose on the sample's own grid.
//   node test/probe-fab-area.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { sampleFor } from '../src/core/fab/device.js';
import { SIMS_DIR } from './lib.js';

const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const top = library.cells[library.top];
console.log('top:', library.top, 'shapes', top.shapes.length, 'refs', top.refs.length);
// the arrays and what their cells hold

// an L-shape (6 vertices) near the middle of the layout, and a 2.4 x 1.3 um device area centred on it
const Ls = top.shapes.filter((s) => s.pts && s.pts.length === 7);
console.log('6-vertex shapes:', Ls.length, 'layers', [...new Set(Ls.map((s) => s.layer))].join(','));
const bbOf = (pts) => pts.reduce((b, [x, y]) => ({ x1: Math.min(b.x1, x), y1: Math.min(b.y1, y), x2: Math.max(b.x2, x), y2: Math.max(b.y2, y) }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
const abs = (s) => s.pts.map(([x, y]) => [x + s.cx, y + s.cy]);
const L = Ls[Math.floor(Ls.length / 2)], lb = bbOf(abs(L));
console.log('L bbox (nm):', JSON.stringify(lb), 'size', (lb.x2 - lb.x1).toFixed(0), 'x', (lb.y2 - lb.y1).toFixed(0));
const cx = (lb.x1 + lb.x2) / 2, cy = (lb.y1 + lb.y2) / 2;
const area = { bb: { x1: cx - 1200, y1: cy - 650, x2: cx + 1200, y2: cy + 650 } };
const smp = sampleFor(area, '3d', 90000, +(process.argv[2] || 0) || null);
console.log('sample grid:', JSON.stringify(smp.grid));
const eng = createEngine({ library, psf: demoProject().psf });
const des = eng.raster(smp.grid, 'designed');
let on = 0; for (const v of des) if (v > 0) on++;
console.log(`designed coverage on the sample grid: ${(100 * on / des.length).toFixed(1)} % of ${des.length} cells`);
// which shapes overlap the area, by bbox
const sbb = (s) => (s.pts ? bbOf(abs(s)) : { x1: s.cx - s.hw, y1: s.cy - s.hh, x2: s.cx + s.hw, y2: s.cy + s.hh });
const inArea = top.shapes.filter((s) => { const b = sbb(s); return b.x2 > area.bb.x1 && b.x1 < area.bb.x2 && b.y2 > area.bb.y1 && b.y1 < area.bb.y2; });
console.log('shapes overlapping the area:', inArea.length, 'kinds', [...new Set(inArea.map((s) => s.kind + (s.pts ? s.pts.length : '')))].join(','));
const del = eng.raster(smp.grid, 'delivered');
let lo = Infinity, hi = -Infinity; for (const v of del) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
console.log(`delivered on the sample grid: min ${lo.toFixed(1)} max ${hi.toFixed(1)} (contrast ${(hi / lo).toFixed(2)}x)`);
// a row through the middle, as text: # designed, . empty
const W = smp.grid.nx, j = Math.floor(smp.grid.ny / 2);
console.log('middle row designed:', Array.from(des.subarray(j * W, j * W + W)).map((v) => (v > 0 ? '#' : '.')).join(''));
