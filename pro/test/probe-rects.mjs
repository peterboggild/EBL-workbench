// How many fragments of the heavy pattern reach the exact rectangle path?
import fs from 'node:fs';
import path from 'node:path';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
import { SIMS_DIR } from './lib.js';
const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const r = fractureCorrect({ library: lib, psf: demoProject().psf }, { fit: 'control', maxIter: 1 });
const n = { total: 0, four: 0, exact: 0, nearRect: 0, collinearRect: 0, other: 0 };
const axisExact = (p) => p.length === 4 && p.every((a, k) => { const b = p[(k + 1) % 4]; return a[0] === b[0] || a[1] === b[1]; });
const axisTol = (p, e = 1e-6) => p.length === 4 && p.every((a, k) => { const b = p[(k + 1) % 4]; return Math.abs(a[0] - b[0]) < e || Math.abs(a[1] - b[1]) < e; });
const dropCollinear = (p, e = 1e-6) => p.filter((b, k) => { const a = p[(k + p.length - 1) % p.length], c = p[(k + 1) % p.length]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > e; });
for (const c of Object.values(r.library.cells)) for (const s of c.shapes) {
  const p = s.pts; n.total++;
  if (p.length === 4) n.four++;
  if (axisExact(p)) n.exact++; else if (axisTol(p)) n.nearRect++; else if (axisTol(dropCollinear(p))) n.collinearRect++; else n.other++;
}
console.log(n);
const ex = {}; let shown = 0;
for (const c of Object.values(r.library.cells)) for (const s of c.shapes) {
  const p = s.pts; if (axisExact(p)) continue;
  const key = s.frag + ' ' + p.length; ex[key] = (ex[key] || 0) + 1;
  if (shown < 3 && p.length <= 8) { shown++; console.log(s.frag, JSON.stringify(p.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]))); }
}
console.log(ex);
const orig = lib.cells[lib.top].shapes.slice(0, 3).map((s) => ({ kind: s.kind, n: s.pts?.length, pts: JSON.stringify(s.pts?.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)])) }));
console.log(orig);
