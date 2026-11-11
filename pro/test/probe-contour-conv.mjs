// Is the contour fit converged when it stops? The 60 x 60 array of 600 nm squares, solved with the
// default stopping rule and again with a far tighter one; the edge-dose spread across the array.
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';

const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };
const lib = makeLibrary();
lib.cells.DOT = makeCell('DOT');
lib.cells.DOT.shapes.push(makeRect(0, 0, 300, 300, 100));
lib.cells.TOP.refs.push(makeRef('DOT', { cols: 60, rows: 60, colStep: [1000, 0], rowStep: [0, 1000] }));
const P = { library: lib, psf: PSF };
const pts = []; for (let i = 0; i < 60; i += 7) for (let j = 0; j < 60; j += 7) pts.push([i * 1000 + 300, j * 1000]);
const ctr = []; for (let i = 0; i < 60; i += 7) for (let j = 0; j < 60; j += 7) ctr.push([i * 1000, j * 1000]);
for (const [label, opts] of [['control', { fit: 'control' }], ['contour default', {}], ['contour tol 1e-5, 600 it', { tol: 1e-5, maxIter: 600 }]]) {
  const t0 = Date.now();
  const r = fractureCorrect(P, opts);
  const e = createEngine({ library: r.library, psf: PSF });
  const g = e.doseAt(pts), c = e.doseAt(ctr);
  const sp = (a) => Math.max(...a) / Math.min(...a);
  console.log(`${label.padEnd(26)} it ${r.stats.iterations}  edge spread ${sp(g).toFixed(3)}  centre spread ${sp(c).toFixed(3)}  edge/target ${(g[0] / 50).toFixed(3)}  centre/target ${(c[0] / 100).toFixed(3)}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
