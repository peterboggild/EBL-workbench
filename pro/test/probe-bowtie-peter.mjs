// Peter's saved BOWTIE TEST project: the bowtie at x ≈ 75.4–78.1 µm, y ≈ −117.3 µm, run with his PSF and
// fracture settings under several correction choices. node test/probe-bowtie-peter.mjs [path]
import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';

const F = process.argv[2] || 'C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST.ebw.json';
const P = projectFromJSON(fs.readFileSync(F, 'utf8'));
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const yAxis = -117300;
const xs = []; for (let x = 75300; x <= 78200; x += 100) xs.push(x);
const pts = xs.map((x) => [x, yAxis]);
const fmt = (a) => a.map((v) => Math.round(v)).join(' ');
const his = { segLen: 500, cornerLen: 100, cornerFrac: 0.25, corners: 'square', interior: 'full', maxFactor: 8, classes: 64 };

const e0 = createEngine(P);
console.log(`x from ${xs[0]} to ${xs.at(-1)} nm in 100 nm steps along y = ${yAxis}; gap at x ≈ 76 900`);
console.log('uncorrected:', fmt(e0.doseAt(pts)));

const run = (name, o) => {
  const t = Date.now();
  const r = fractureCorrect(P, { ...his, region, ...o });
  const ms = Date.now() - t;
  const s = r.stats;
  const inR = []; for (const c of Object.values(r.library.cells)) for (const sh of c.shapes) { const x = sh.cx, y = sh.cy; if (x > region.x1 && x < region.x2 && y > region.y1 && y < region.y2) inR.push(sh); }
  const byKind = {}; for (const sh of inR) { const k = sh.fragKind || sh.kind; (byKind[k] ||= []).push(sh.writeDose); }
  const rng = Object.entries(byKind).map(([k, v]) => `${k} ${Math.round(Math.min(...v))}–${Math.round(Math.max(...v))}`).join(', ');
  const d = createEngine({ library: r.library, psf: P.psf }).doseAt(pts);
  console.log(`\n${name}: ${s.fragments} fragments, ${s.converged ? 'converged' : 'NOT converged'} in ${s.iterations}, capped ${s.capped ?? '-'}, ${(ms / 1000).toFixed(1)} s`);
  console.log('   writing doses in region:', rng);
  console.log('   delivered:', fmt(d));
};
run('long range only (panel default)', { range: 'long' });
run('fractured, contour, his settings', {});
run('fractured, control points, natural corners', { fit: 'control', corners: 'natural' });
run('fractured, control points, natural corners, finer (seg 150, corner 60, tile 200)', { fit: 'control', corners: 'natural', segLen: 150, cornerLen: 60, tile: 200 });
run('fractured, control points, square corners, finer', { fit: 'control', corners: 'square', segLen: 150, cornerLen: 60, tile: 200 });
