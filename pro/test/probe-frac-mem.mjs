// Memory of the fracture stage on a large GDS: fragments, outline samples and points, heap at the first
// heavy request (the targets), then stop.   node --max-old-space-size=16000 test/probe-frac-mem.mjs "<gds>" [sampleNm]
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const mb = () => { const m = process.memoryUsage(); return `heap ${(m.heapUsed / 1e6).toFixed(0)} MB, rss ${(m.rss / 1e6).toFixed(0)} MB`; };
global.gc?.(); console.log('start', mb());
const t0 = Date.now(); let fr = null;
try {
  await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, process.argv[3] === 'control' ? { fit: 'control' } : { fit: 'contour', sampleNm: +(process.argv[3] || 25) }, (p) => { if (p.stage === 'fractured') fr = p; }, async (req) => {
    if (req.kind === 'fracture') return null;
    global.gc?.();
    console.log(`at '${req.kind}' after ${((Date.now() - t0) / 1000).toFixed(0)} s: ${fr?.fragments} fragments, ${req.pts.length} points (${req.pts.length - (fr?.fragments || 0)} outline samples); ${mb()}`);
    throw new Error('stop');
  });
} catch (e) { if (e.message !== 'stop') throw e; }
