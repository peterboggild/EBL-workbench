// The fractured correction's full output on fixed inputs, saved and compared (node test/probe-frac-ident.mjs save|check):
// used to prove a refactor (the parallel fracture) changes nothing.
import fs from 'fs';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject, projectFromJSON } from '../src/core/project.js';
const out = process.env.TEMP + '/frac-ident.json';
const cases = [
  ['demo contour', demoProject(), { fit: 'contour' }],
  ['demo control', demoProject(), { fit: 'control', corners: 'natural' }],
  ['bowtie region', projectFromJSON(fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST2.ebw.json', 'utf8')), { fit: 'contour', region: { x1: 74900, y1: -118200, x2: 78600, y2: -116300 } }],
];
const sig = (r) => { const c = []; for (const [n, cell] of Object.entries(r.library.cells)) for (const s of cell.shapes) c.push(`${n}|${s.layer}|${s.frag}|${s.writeDose.toPrecision(12)}|${s.doseClass}|${s.pts.length}|${s.cx.toFixed(6)}|${s.cy.toFixed(6)}`); return { shapes: c, classes: r.classes.map((v) => v.toPrecision(12)), frags: r.stats.fragments, samples: r.stats.samples, slivers: r.stats.slivers }; };
const res = Object.fromEntries(cases.map(([n, p, o]) => [n, sig(fractureCorrect(p, o))]));
if (process.argv[2] === 'save') { fs.writeFileSync(out, JSON.stringify(res)); console.log('saved', Object.entries(res).map(([n, v]) => `${n}: ${v.shapes.length} shapes`).join(', ')); }
else {
  const old = JSON.parse(fs.readFileSync(out, 'utf8')); let bad = 0;
  for (const n of Object.keys(res)) { const a = JSON.stringify(old[n]), b = JSON.stringify(res[n]); console.log(n, a === b ? 'IDENTICAL' : 'DIFFERS'); if (a !== b) { bad++; const x = old[n].shapes, y = res[n].shapes; console.log('  counts', x.length, y.length, old[n].frags, res[n].frags, old[n].samples, res[n].samples); } }
  process.exitCode = bad ? 1 : 0;
}
