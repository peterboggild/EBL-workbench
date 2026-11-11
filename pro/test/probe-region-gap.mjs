// region vs whole chip on BOWTIE TEST2: the dose at the bowtie split into what the bowtie writes and what
// the rest of the chip sends, so the 2 % plateau gap can be pinned on one of the two
import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { makeLibrary } from '../src/core/geom/library.js';
const P = projectFromJSON(fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST2.ebw.json', 'utf8'));
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const pts = [[75700, -117250], [76000, -117270], [77700, -117300], [77400, -117290]];
const opts = { segLen: 500, cornerLen: 100, cornerFrac: 0.25, corners: 'square', fit: 'contour' };
const inR = (s) => s.cx > region.x1 && s.cx < region.x2 && s.cy > region.y1 && s.cy < region.y2;
const split = (lib) => {
  // bowtie part: top-cell shapes inside the region; the rest: everything else (top shapes outside + all refs)
  const T = lib.cells[lib.top];
  const a = { ...lib, cells: { ...lib.cells, [lib.top]: { ...T, shapes: T.shapes.filter(inR), refs: [] } } };
  const b = { ...lib, cells: { ...lib.cells, [lib.top]: { ...T, shapes: T.shapes.filter((s) => !inR(s)) } } };
  return [a, b];
};
for (const [name, o] of [['region', { region }], ['whole chip', {}]]) {
  const t = Date.now();
  const r = fractureCorrect(P, { ...opts, ...o }, (p) => { if (p.stage !== globalThis.__st) { globalThis.__st = p.stage; console.log(`   ${((Date.now() - t) / 1000).toFixed(0)} s ${p.stage}`); } });
  const [a, b] = split(r.library);
  const da = createEngine({ library: a, psf: P.psf }).doseAt(pts), db = createEngine({ library: b, psf: P.psf }).doseAt(pts), dt = createEngine({ library: r.library, psf: P.psf }).doseAt(pts);
  const wa = a.cells[a.top].shapes.map((s) => s.writeDose);
  console.log(`${name}: ${((Date.now() - t) / 1000).toFixed(0)} s; bowtie writes ${Math.min(...wa).toFixed(1)}-${Math.max(...wa).toFixed(1)}`);
  console.log('   total', dt.map((v) => v.toFixed(2)).join(' '), '| from bowtie', da.map((v) => v.toFixed(2)).join(' '), '| from the rest', db.map((v) => v.toFixed(2)).join(' '));
}
