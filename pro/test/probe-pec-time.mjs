// Where does the fractured correction spend its time? Heavy pattern, per stage, per fit, per PSF.
//   node test/probe-pec-time.mjs [default|mc] [contour|control]
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
import { SIMS_DIR } from './lib.js';

const [which = 'default', fit = 'contour'] = process.argv.slice(2);
const psf = which === 'mc' ? JSON.parse(fs.readFileSync(path.join(process.env.TEMP || '.', 'ebw-mcpsf.json'), 'utf8')) : demoProject().psf;
const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const marks = []; const t0 = Date.now();
const r = fractureCorrect({ library, psf }, { fit }, (p) => marks.push({ t: Date.now() - t0, s: p.stage, f: p.stageFrac, it: p.iteration, entries: p.entries, lr: p.lrEntries, pts: p.points }));
const T = Date.now() - t0;
const at = (pred) => (marks.find(pred) || {}).t;
const tFr = at((m) => m.s === 'fracture' && m.f === 1), tRef0 = at((m) => m.s === 'sr' && m.f === 0.02);
const tSr1 = at((m) => m.s === 'sr' && m.f > 0.02 && m.f < 1) , tLr0 = at((m) => m.s === 'lr' && m.f === 0), tLr1 = at((m) => m.s === 'lr' && m.f === 1);
const tSolveEnd = at((m) => m.s === 'finish');
const op = marks.find((m) => m.s === 'operator') || {};
console.log(`${which} PSF, ${fit}: total ${(T / 1000).toFixed(1)} s, ${r.stats.fragments} fragments, ${r.stats.samples || 0} samples, ${r.stats.iterations} iterations, SR entries ${op.entries}, LR entries ${op.lr}`);
console.log(`  fracture ${((tFr) / 1000).toFixed(1)} s`);
if (tRef0) console.log(`  targets (short-range dose of the design at the samples) ~${(((tSr1 ?? tLr0) - tRef0) / 1000).toFixed(1)} s`);
console.log(`  short-range operator ${((tLr0 - (tSr1 ?? tFr)) / 1000).toFixed(1)} s`);
console.log(`  long-range operator ${((tLr1 - tLr0) / 1000).toFixed(1)} s`);
console.log(`  solve ${((tSolveEnd - tLr1) / 1000).toFixed(1)} s (${r.stats.iterations} iterations)`);
console.log(`  finish (classes, check) ${((T - tSolveEnd) / 1000).toFixed(1)} s`);
