// Rasters of every field at several grids, on the demo project and on a GDS, written to (or
// compared with) a reference file: proves an engine change leaves the numbers bit-identical.
//   node test/probe-raster-ident.mjs save|check "<file.gds>" <ref.bin>
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { cellBBox } from '../src/core/geom/library.js';
const [mode, file, ref] = process.argv.slice(2);
const out = [];
for (const project of [demoProject(), { ...demoProject(), library: readGds(fs.readFileSync(file)).library, writing: null }]) {
  const lib = project.library, e = createEngine(project), bb = cellBBox(lib, lib.top);
  const cx = (bb.x1 + bb.x2) / 2, cy = (bb.y1 + bb.y2) / 2, w = bb.x2 - bb.x1;
  for (const z of [1, 7, 50]) {
    const s = w / 300 / z, grid = { x0: cx - 150 * s + 0.37 * s, y0: cy - 90 * s, dx: s, nx: 300, ny: 180 };
    for (const f of ['designed', 'longrange', 'delivered']) out.push(e.raster(grid, f));
  }
  const pts = []; for (let k = 0; k < 400; k++) pts.push([bb.x1 + w * k / 400, cy + 0.1 * w * Math.sin(k)]);
  out.push(Float32Array.from(e.doseAt(pts, 'delivered')));
}
const buf = Buffer.concat(out.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
if (mode === 'save') { fs.writeFileSync(ref, buf); console.log(`saved ${out.length} rasters, ${buf.length} bytes`); }
else { const old = fs.readFileSync(ref); console.log(old.equals(buf) ? `IDENTICAL: ${out.length} rasters, ${buf.length} bytes` : `DIFFERENT (${old.length} vs ${buf.length} bytes)`); process.exitCode = old.equals(buf) ? 0 : 1; }
