// The fast short-range paths against the general quadrature: random Manhattan polygons (rectangles,
// L shapes, U shapes) and points inside, outside and on edges, for the default PSF (Gaussian closed
// form) and the Monte Carlo table PSF (Gaussian-sum fit). Prints the worst error per PSF.
import fs from 'node:fs';
import path from 'node:path';
import { splitPSF } from '../src/core/psf/split.js';
import { psfFromSettings } from '../src/core/psf/settings.js';
import { srCumulative, polygonSR, SR_OPTIONS } from '../src/core/exposure/shortrange.js';
import { demoProject } from '../src/core/project.js';

const dmOf = (p, x, y) => { let dm = Infinity; for (let q = 0; q < p.length; q++) { const A = p[q], B = p[(q + 1) % p.length]; const ex = B[0]-A[0], ey = B[1]-A[1], L2 = ex*ex+ey*ey; let t = ((x-A[0])*ex+(y-A[1])*ey)/L2; t = Math.max(0, Math.min(1, t)); dm = Math.min(dm, Math.hypot(x-A[0]-t*ex, y-A[1]-t*ey)); } return dm; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const shapes = [];
for (let i = 0; i < 60; i++) {
  const w = 20 + rnd() * 400, h = 20 + rnd() * 400, x = rnd() * 50, y = rnd() * 50;
  const k = i % 3;
  if (k === 0) shapes.push([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  else if (k === 1) { const a = w * (0.2 + 0.6 * rnd()), b = h * (0.2 + 0.6 * rnd()); shapes.push([[x, y], [x + w, y], [x + w, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]]); }
  else { const a = w / 3, b = h * 0.6; shapes.push([[x, y], [x + w, y], [x + w, y + h], [x + w - a, y + h], [x + w - a, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]]); }
}
const psfs = { default: demoProject().psf };
const mcFile = path.join(process.env.TEMP || '.', 'ebw-mcpsf.json');
if (fs.existsSync(mcFile)) psfs.mc = JSON.parse(fs.readFileSync(mcFile, 'utf8'));
for (const [name, settings] of Object.entries(psfs)) {
  const psf = psfFromSettings(settings);
  const split = splitPSF(psf);
  const K = srCumulative(split, !!psf.gauss);
  let worstFar = 0, worst = 0, n = 0, tFast = 0, tSlow = 0;
  for (const p of shapes) {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const pts = [];
    for (let j = 0; j < 12; j++) pts.push([Math.min(...xs) - 150 + rnd() * (Math.max(...xs) - Math.min(...xs) + 300), Math.min(...ys) - 150 + rnd() * (Math.max(...ys) - Math.min(...ys) + 300)]);
    pts.push([p[1][0], (p[1][1] + p[2][1]) / 2]);                    // on an edge
    pts.push([p[0][0], p[0][1]]);                                     // on a corner
    for (const [x, y] of pts) {
      let t0 = performance.now(); SR_OPTIONS.rectClosedForm = true; const a = polygonSR(K, p, x, y); tFast += performance.now() - t0;
      t0 = performance.now(); SR_OPTIONS.rectClosedForm = false; const b = polygonSR(K, p, x, y); tSlow += performance.now() - t0;
      SR_OPTIONS.rectClosedForm = true;
      { const e = Math.abs(a - b) / K.total; if (e > worst) { worst = e; let dm = Infinity; for (let q = 0; q < p.length; q++) { const A = p[q], B = p[(q + 1) % p.length]; const ex = B[0]-A[0], ey = B[1]-A[1], L2 = ex*ex+ey*ey; let t = ((x-A[0])*ex+(y-A[1])*ey)/L2; t = Math.max(0, Math.min(1, t)); dm = Math.min(dm, Math.hypot(x-A[0]-t*ex, y-A[1]-t*ey)); } let dv = Math.min(...p.map((V) => Math.hypot(x-V[0], y-V[1]))); globalThis.__w = { e, dm, dv }; } if (dmOf(p, x, y) >= 1 || dmOf(p, x, y) < 1e-9) worstFar = Math.max(worstFar, e); n++; }
    }
  }
  console.log(`${name.padEnd(8)} closed form: ${K.gauss ? 'exact Gaussian terms' : K.gaussFit ? `Gaussian-sum fit (${K.gaussFit.length} terms, fit error ${(100 * K.fitErr).toFixed(3)} % of the total)` : `none (fit error ${(100 * (K.fitErr ?? NaN)).toFixed(3)} %)`}; ${n} points: worst |fast − quadrature| = ${(100 * worst).toExponential(2)} % of the short-range total; fast ${(tFast / n * 1000).toFixed(1)} µs, quadrature ${(tSlow / n * 1000).toFixed(1)} µs per polygon`); console.log('   at points on an edge or at least 1 nm from every edge: worst ' + (100 * worstFar).toExponential(2) + ' % of the short-range total'); console.log('   worst point overall: ' + (globalThis.__w ? 'distance to nearest edge ' + globalThis.__w.dm.toFixed(3) + ' nm, to nearest vertex ' + globalThis.__w.dv.toFixed(3) + ' nm' : '')); globalThis.__w = null;
}
