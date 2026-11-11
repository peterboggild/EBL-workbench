// Peter's readout point on the heavy pattern: is 85 % of target the uncorrected or the corrected dose?
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { demoProject } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch, toPSF } from '../src/core/mc/result.js';
import { SIMS_DIR } from './lib.js';

const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds')), { merge: false }).library;
const P = [[18617, -9060]];
const cfg = { E0: 100, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 };
const t = createTransport(cfg), acc = makeAccumulator(t);
for (let b = 0; b < 150; b++) addBatch(acc, t.runBatch(400, 3, b));
const m = toPSF(acc, { model: 'gauss-exp', objective: 'energy' });
const mcPsf = { mode: 'mc', mc: { r: Array.from(m.r), f: Array.from(m.f), relErr: m.relErr, meta: m.meta, fit: m.fit, model: 'gauss-exp', useFit: false, objective: 'energy' } };
for (const [name, psf] of [['demo PSF', demoProject().psf], ['Monte Carlo PSF', mcPsf]]) {
  const project = { library: lib, psf };
  const d = createEngine(project);
  const des = d.doseAt(P, 'designed')[0], unc = d.doseAt(P, 'delivered')[0];
  const w = fractureCorrect(project, {});
  const cor = createEngine({ library: w.library, psf }).doseAt(P, 'delivered')[0];
  console.log(`${name.padEnd(16)} designed ${des.toFixed(1)}  uncorrected ${(100 * unc / des).toFixed(1)} %  fractured ${(100 * cor / des).toFixed(1)} % of target`);
}
