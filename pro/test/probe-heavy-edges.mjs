// Why are the L edges weak after Fracture & correct on the heavy pattern? (Peter, 2026-10-03)
// Corrects the heavy test pattern with the default options (and variants), then reads the
// delivered dose across one L arm: at the designed edges, at the centre, and the edge slope.
//   node test/probe-heavy-edges.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { demoProject } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { SIMS_DIR } from './lib.js';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch, toPSF } from '../src/core/mc/result.js';
import { psfFromSettings, psfLabel } from '../src/core/psf/settings.js';
const PEC5B_BEAMFOX = { interior: 'band', corners: 'natural', minFactor: 0.93, maxFactor: 4 };

const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
let psf = demoProject().psf;
let project = { library: lib, psf };
const top = lib.cells[lib.top];
// an L in the middle of the field of L's (its arms are 100 nm wide, the L is 200 × 200 nm)
const Ls = top.shapes.filter((s) => s.kind === 'poly' && s.pts.length === 7);
const L = Ls[Math.floor(Ls.length / 2)];
const xs = L.pts.map((p) => p[0]), ys = L.pts.map((p) => p[1]);
console.log(`L at (${(L.cx / 1000).toFixed(2)}, ${(L.cy / 1000).toFixed(2)}) µm; arm width 100 nm; target dose ${L.dose}`);
// the top bar: x from -100 to +100, y from -14.3 to +85.7 (relative to the centre)
const yTop = L.cy + Math.max(...ys), yBot = L.cy + Math.max(...ys) - 100, xMid = L.cx + 50;

function across(eng, label) {
  // vertical cut through the top bar at x = +50 nm: edges at yBot and yTop
  const pts = []; for (let d = -60; d <= 160; d += 1) pts.push([xMid, yBot + d]);
  const v = eng.doseAt(pts, 'delivered');
  const at = (d) => v[d + 60];
  const T = L.dose;
  const slope = (d) => (at(d + 2) - at(d - 2)) / 4;     // per nm
  console.log(`${label.padEnd(44)} edge ${(at(0) / T).toFixed(3)} / ${(at(100) / T).toFixed(3)}   centre ${(at(50) / T).toFixed(3)}   peak ${(Math.max(...v) / T).toFixed(3)}   edge slope ${(Math.abs(slope(0)) / T * 100).toFixed(2)} %/nm`);
}

for (const which of ['demo PSF', 'Monte Carlo PSF']) {
if (which === 'Monte Carlo PSF') {
  const cfg = { E0: 100, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 };
  const t = createTransport(cfg), acc = makeAccumulator(t);
  for (let b = 0; b < 150; b++) addBatch(acc, t.runBatch(400, 3, b));
  const m = toPSF(acc, { model: 'gauss-exp', objective: 'energy' });
  psf = { mode: 'mc', mc: { r: Array.from(m.r), f: Array.from(m.f), relErr: m.relErr, meta: m.meta, fit: m.fit, model: 'gauss-exp', useFit: false, objective: 'energy' } };
  project = { library: lib, psf };
}
console.log(`\n${which}: ${psfLabel(psfFromSettings(psf))}`);
const design = createEngine(project);
across(design, 'design, uncorrected');
for (const [label, opts] of [
  ['fractured, defaults (edge strip 50 nm)', {}],
  ['fractured, defaults + interiors "band"', { interior: 'band' }],
  ['fractured, long range correction only', { range: 'long' }],
  ['fractured, Beamfox style (band, natural, ¼)', { ...PEC5B_BEAMFOX, cornerFrac: 0.25 }],
]) {
  const t0 = Date.now();
  const w = fractureCorrect(project, opts);
  const eng = createEngine({ library: w.library, psf });
  across(eng, label + ` (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
}
