// The JavaScript side's memory in DSW mode on a large GDS: the native core is stubbed (targets, short-range
// rows kept natively, the solve), so what remains is what the page's correction worker must hold.
//   node --expose-gc --max-old-space-size=16000 test/probe-frac-mem2.mjs "<gds>" [contour|control] [sampleNm]
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const fit = process.argv[3] || 'contour', sampleNm = +(process.argv[4] || 25);
const mb = () => { global.gc?.(); const m = process.memoryUsage(); return `heap ${(m.heapUsed / 1e6).toFixed(0)} MB (+${(m.arrayBuffers / 1e6).toFixed(0)} MB buffers)`; };
console.log('start', mb());
const t0 = Date.now(), s = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
const r = await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, { fit, sampleNm, packed: true }, null, async (req) => {
  if (req.kind === 'fracture') return null;
  if (req.kind === 'targets') { console.log(`${s()} targets: ${req.pts.length} points; ${mb()}`); return new Float64Array(req.pts.length).fill(1); }
  if (req.kind === 'sr') { console.log(`${s()} sr; ${mb()}`); return { token: 1, entries: 0 }; }
  if (req.kind === 'solve') {
    console.log(`${s()} solve (lr data ${req.lr ? 'yes' : 'no'}); ${mb()}`);
    const P = req.prob; return { write: Float64Array.from(P.base), cls: new Int32Array(P.nF), classes: new Float64Array(P.classes).fill(100), gotQ: new Float64Array(P.nP).fill(1), history: new Float64Array([0]), it: 1, err: 0, lo: 100, hi: 100 };
  }
  return null;
});
console.log(`${s()} done: ${r.stats.fragments} fragments; ${mb()}`);
