// Speed vs precision of the contour fit: outline sample spacing on the heavy pattern (default PSF).
// Precision = the delivered dose along a row of L bars against the finest run.
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { SIMS_DIR } from './lib.js';

const psf = demoProject().psf;
const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const Ls = lib.cells[lib.top].shapes.filter((s) => s.kind === 'poly' && s.pts.length === 7);
const L = Ls[Math.floor(Ls.length / 2)];
const ys = L.pts.map((p) => p[1] + L.cy), xs = L.pts.map((p) => p[0] + L.cx);
const yc = Math.max(...ys) - 50, x0 = Math.min(...xs) - 1200;
const pts = []; for (let x = x0; x <= x0 + 2800; x += 2) pts.push([x, yc]);
let ref = null;
for (const h of (process.argv[2] || '12.5,25,50,100,200').split(',').map(Number)) {
  const t0 = Date.now();
  const r = fractureCorrect({ library: lib, psf }, { sampleNm: h });
  const s = (Date.now() - t0) / 1000;
  const d = createEngine({ library: r.library, psf }).doseAt(pts, 'delivered');
  const T = L.dose;
  if (!ref) ref = d;
  let dev = 0; for (let i = 0; i < d.length; i++) dev = Math.max(dev, Math.abs(d[i] - ref[i]) / T);
  console.log(`sample ${String(h).padStart(5)} nm: ${s.toFixed(1).padStart(5)} s, ${r.stats.samples} samples, peak ${(Math.max(...d) / T).toFixed(3)}, worst difference from finest ${(100 * dev).toFixed(2)} % of target`);
}
