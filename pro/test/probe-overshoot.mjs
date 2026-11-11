// Overshoot inside corrected features: a cut along the top bar of the L's of the heavy pattern
// (through the corner and the line end), as in a cut-line across a row of L's.
//   node test/probe-overshoot.mjs [variant ...]
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { SIMS_DIR } from './lib.js';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch, toPSF } from '../src/core/mc/result.js';

const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const top = lib.cells[lib.top];
const Ls = top.shapes.filter((s) => s.kind === 'poly' && s.pts.length === 7);
const L = Ls[Math.floor(Ls.length / 2)];
const xs = L.pts.map((p) => p[0] + L.cx), ys = L.pts.map((p) => p[1] + L.cy);
const x0 = Math.min(...xs), x1 = Math.max(...xs), yTop = Math.max(...ys);
const yc = yTop - 50;                                   // centre line of the 100 nm top bar
const cache = path.join(process.env.TEMP || '.', 'ebw-mcpsf.json');
let psf;
if (fs.existsSync(cache)) psf = JSON.parse(fs.readFileSync(cache, 'utf8'));
else {
  const t = createTransport({ E0: 100, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 }), acc = makeAccumulator(t);
  for (let b = 0; b < 150; b++) addBatch(acc, t.runBatch(400, 3, b));
  const m = toPSF(acc, { model: 'gauss-exp', objective: 'energy' });
  psf = { mode: 'mc', mc: { r: Array.from(m.r), f: Array.from(m.f), relErr: m.relErr, meta: m.meta, fit: m.fit, model: 'gauss-exp', useFit: false, objective: 'energy' } };
  fs.writeFileSync(cache, JSON.stringify(psf));
}
const project = { library: lib, psf };
const T = L.dose;
function profile(eng, label) {
  const pts = []; for (let x = x0 - 40; x <= x1 + 40; x += 1) pts.push([x, yc]);
  const v = eng.doseAt(pts, 'delivered');
  let pk = 0, at = 0; v.forEach((d, i) => { if (d > pk) { pk = d; at = i; } });
  const inside = v.filter((_, i) => pts[i][0] > x0 + 2 && pts[i][0] < x1 - 2);
  const mean = inside.reduce((a, b) => a + b, 0) / inside.length;
  const ripple = Math.max(...inside) / Math.min(...inside);
  const edgeL = v[40] / T, edgeR = v[Math.round(x1 - x0) + 40] / T;
  console.log(`${label.padEnd(40)} peak ${(pk / T).toFixed(3)} at x=${(pts[at][0] - x0).toFixed(0)} nm   mean ${(mean / T).toFixed(3)}   max/min inside ${ripple.toFixed(2)}   edges ${edgeL.toFixed(2)} / ${edgeR.toFixed(2)}`);
}
console.log(`L bar from x=${x0} to ${x1} nm, cut at y=${yc}`);
profile(createEngine(project), 'uncorrected');
const variants = {
  control: { fit: 'control' }, contour: {}, contourBand: { interior: 'band' },
  lr: { range: 'long' },
};
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(variants)) {
  const t0 = Date.now();
  const w = fractureCorrect(project, variants[k]);
  profile(createEngine({ library: w.library, psf }), `${k} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
