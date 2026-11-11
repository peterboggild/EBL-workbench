import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
const P = projectFromJSON(fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST.ebw.json', 'utf8'));
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const his = { segLen: 500, cornerLen: 100, cornerFrac: 0.25, interior: 'full' };
// the real tip-to-tip axis: left tip (76871,-117341), right tip (76940,-117335); bases at x 75400 / 78090
const A = [75142.1, -117228.3], B = [78445.7, -117430.7];
const pts = []; for (let k = 0; k <= 540; k++) { const t = k / 540; pts.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]); }
for (const [name, o] of [['control, square', { fit: 'control', corners: 'square' }], ['control, natural', { fit: 'control', corners: 'natural' }], ['contour, square', { fit: 'contour', corners: 'square' }], ['contour, natural', { fit: 'contour', corners: 'natural' }]]) {
  const r = fractureCorrect(P, { ...his, region, ...o });
  const d = createEngine({ library: r.library, psf: P.psf }).doseAt(pts);
  const ws = []; for (const c of Object.values(r.library.cells)) for (const s of c.shapes) if (s.cx > region.x1 && s.cx < region.x2 && s.cy > region.y1 && s.cy < region.y2) ws.push(s.writeDose);
  const mid = d.slice(60, 230); const near = d.slice(230, 330);
  console.log(`${name.padEnd(18)} ${r.stats.converged ? 'conv' : 'NOT '} writing ${Math.round(Math.min(...ws))}-${Math.round(Math.max(...ws))}  flat ${Math.round(Math.min(...mid))}-${Math.round(Math.max(...mid))}  max near tips ${Math.round(Math.max(...near))}`);
}
