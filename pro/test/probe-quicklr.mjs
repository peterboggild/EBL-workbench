// Quick long-range correction (quicklr.js) on a GDS: time, grid, convergence, factor range.
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { demoProject } from '../src/core/project.js';
import { quickLongRange } from '../src/core/pec/quicklr.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const q = quickLongRange({ library: lib, psf: demoProject().psf });
let lo = Infinity, hi = -Infinity; for (const v of q.factor) { if (v < lo) lo = v; if (v > hi) hi = v; }
console.log(`quick LR: ${q.ms} ms (rasters ${q.msRaster}, iterations ${q.msIter}, fill ${q.msFill} ms), grid ${q.grid.nx} × ${q.grid.ny} of ${(q.grid.dx / 1000).toFixed(2)} µm, ${q.iterations} iterations, max change ${q.maxErr.toExponential(1)}, factor ${lo.toFixed(3)}–${hi.toFixed(3)}, srSelf ${q.srSelf.toFixed(3)}`);
