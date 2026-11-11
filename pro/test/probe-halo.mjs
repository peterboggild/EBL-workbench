import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';
const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };

// a 240 × 240 µm field: pads, gratings, a dot array — dense on the left, sparse on the right
const lib = makeLibrary();
const top = lib.cells.TOP;
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
  const x = um(-110 + 40 * i), y = um(-110 + 40 * j);
  if ((i + j) % 3 === 0) top.shapes.push(makeRect(x, y, um(6 + 2 * i), um(5), 100));
  else if ((i + j) % 3 === 1) for (let k = 0; k < 8; k++) top.shapes.push(makeRect(x + k * 300, y, 60, um(4), 100));
  else top.shapes.push(makeRect(x, y, 80, um(8), 100));
}
lib.cells.DOT = makeCell('DOT');
lib.cells.DOT.shapes.push(makeRect(0, 0, 250, 250, 100));
top.refs.push(makeRef('DOT', { x: um(115), y: um(-60), cols: 50, rows: 50, colStep: [1000, 0], rowStep: [0, 1000] }));
const P = { library: lib, psf: PSF };
const full = fractureCorrect(P, { fit: 'contour' });
const region = { x1: um(55), y1: um(-75), x2: um(100), y2: um(-25) };
for (const halo of [null, 5000, 2000, 1000, 400]) {
  const t = Date.now(), r = fractureCorrect(P, { fit: 'contour', region, halo });
  const pts = r.controls.map((c) => [c.x, c.y]);
  const a = createEngine({ library: r.library, psf: PSF }).doseAt(pts), b = createEngine({ library: full.library, psf: PSF }).doseAt(pts);
  let w = 0; for (let k = 0; k < a.length; k++) w = Math.max(w, Math.abs(a[k] / b[k] - 1));
  console.log(`halo ${halo ?? 'default'} (${(r.stats.region.halo / 1000).toFixed(1)} µm): ${r.stats.fragments} solved, ${r.stats.converged ? 'converged' : 'NOT converged'} in ${r.stats.iterations}, capped ${r.stats.capped}, vs full worst ${(100 * w).toFixed(2)} %, ${Date.now() - t} ms`);
}
