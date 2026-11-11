import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
const txt = fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST2.ebw.json', 'utf8'), j = JSON.parse(txt), P = projectFromJSON(txt);
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const { a: A, b: B } = j.session.exposure.line;
const pts = []; for (let k = 0; k <= 400; k++) { const t = k / 400; pts.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]); }
const his = { segLen: 500, cornerLen: 100, cornerFrac: 0.25, corners: 'square', fit: 'contour', sampleNm: 12.5 };
for (const [name, o] of [['region, his', { region }], ['region, tile 150 seg 150 corner 60', { region, tile: 150, segLen: 150, cornerLen: 60 }], ['region, tile 100 seg 100 corner 50 edge 30', { region, tile: 100, segLen: 100, cornerLen: 50, w: 30 }]]) {
  const t = Date.now(); const r = fractureCorrect(P, { ...his, ...o });
  const d = createEngine({ library: r.library, psf: P.psf }).doseAt(pts);
  const ws = []; for (const c of Object.values(r.library.cells)) for (const s of c.shapes) if (s.cx > region.x1 && s.cx < region.x2 && s.cy > region.y1 && s.cy < region.y2) ws.push(Math.round(s.writeDose));
  console.log(`${name}: ${((Date.now() - t) / 1000).toFixed(1)} s, ${r.stats.converged ? 'conv' : 'NOT'}, outline rms ${(100 * r.stats.outlineRms).toFixed(2)} worst ${(100 * r.stats.outlineWorst).toFixed(2)} %, writing ${Math.min(...ws)}-${Math.max(...ws)}`);
  console.log('   every 10th:', d.filter((_, i) => i % 10 === 0).map(Math.round).join(' '));
}
