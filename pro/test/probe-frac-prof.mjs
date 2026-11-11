import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const t0 = Date.now(); let last = 0;
setTimeout(() => { console.log('stop at', (Date.now() - t0) / 1000, 's'); process.exit(0); }, +(process.argv[3] || 90) * 1000);
await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, { fit: 'contour' }, (p) => {
  if (Date.now() - t0 > +(process.argv[3] || 90) * 1000) { console.log('stop', p.stage, JSON.stringify(p).slice(0,200)); process.exit(0); }
  if (Date.now() - last > 10000) { last = Date.now(); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s', p.stage, JSON.stringify(p).slice(0, 220)); }
});
