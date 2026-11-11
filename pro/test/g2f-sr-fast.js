// Gate: the fast short-range paths agree with the general angular quadrature.
//   - Gaussian terms: rectangles and every Manhattan polygon (L, U, holes) in closed form, exact.
//   - A tabulated kernel (here a Gaussian + exponential profile sampled like a Monte Carlo table) is
//     represented as a fitted Gaussian sum, used only when the fit holds; points on an edge or at
//     least 1 nm from every edge must agree within 0.1 % of the short-range total.
//   - A kernel no Gaussian sum can follow (a top hat) is refused and keeps the quadrature.
//   node test/g2f-sr-fast.js
import { check, section, summary } from './lib.js';
import { srCumulative, polygonSR, SR_OPTIONS, FIT_TOL } from '../src/core/exposure/shortrange.js';

let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const shapes = [];
for (let i = 0; i < 45; i++) {
  const w = 20 + rnd() * 400, h = 20 + rnd() * 400, x = rnd() * 50, y = rnd() * 50, k = i % 3;
  if (k === 0) shapes.push([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  else if (k === 1) { const a = w * (0.2 + 0.6 * rnd()), b = h * (0.2 + 0.6 * rnd()); shapes.push([[x, y], [x + w, y], [x + w, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]]); }
  else { const a = w / 3, b = h * 0.6; shapes.push([[x, y], [x + w, y], [x + w, y + h], [x + w - a, y + h], [x + w - a, y + b], [x + a, y + b], [x + a, y + h], [x, y + h]]); }
}
// a clockwise hole inside a square: Manhattan with a negative ring is handled per polygon ring
const hole = [[100, 100], [100, 200], [200, 200], [200, 100]];
const dmOf = (p, x, y) => { let dm = Infinity; for (let q = 0; q < p.length; q++) { const A = p[q], B = p[(q + 1) % p.length]; const ex = B[0] - A[0], ey = B[1] - A[1], L2 = ex * ex + ey * ey; let t = ((x - A[0]) * ex + (y - A[1]) * ey) / L2; t = Math.max(0, Math.min(1, t)); dm = Math.min(dm, Math.hypot(x - A[0] - t * ex, y - A[1] - t * ey)); } return dm; };
function compare(K, polys) {
  let worst = 0, n = 0;
  for (const p of polys) {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const pts = [[p[1][0], (p[1][1] + p[2][1]) / 2], [p[0][0], p[0][1]]];
    for (let j = 0; j < 14; j++) pts.push([Math.min(...xs) - 150 + rnd() * (Math.max(...xs) - Math.min(...xs) + 300), Math.min(...ys) - 150 + rnd() * (Math.max(...ys) - Math.min(...ys) + 300)]);
    for (const [x, y] of pts) {
      const d = dmOf(p, x, y);
      if (d > 1e-9 && d < 1) continue;                       // below a nanometre a table says nothing
      SR_OPTIONS.rectClosedForm = true; const a = polygonSR(K, p, x, y);
      SR_OPTIONS.rectClosedForm = false; const b = polygonSR(K, p, x, y);
      SR_OPTIONS.rectClosedForm = true;
      worst = Math.max(worst, Math.abs(a - b) / K.total); n++;
    }
  }
  return { worst, n };
}
// a log-spaced radial table like the Monte Carlo PSF's (first radius 0.18 nm)
function tableSplit(fn, rMax) {
  const r = [], f = [];
  for (let i = 0; i < 137; i++) { const ri = 0.17678 * Math.pow(65756 / 0.17678, i / 136); r.push(ri); f.push(fn(ri)); }
  return { r, sr: { f }, rMaxSR: rMax };
}

section('Gaussian terms: closed form for every Manhattan polygon');
{
  const split = { sr: { terms: [{ w: 0.3, s: 8.05 }, { w: 0.05, s: 40 }] }, rMaxSR: 400 };
  const K = srCumulative(split, true);
  const { worst, n } = compare(K, [...shapes, hole]);
  check('closed form = quadrature (rectangles, L, U shapes, a clockwise square)', worst < 1e-8, `${n} points, worst ${worst.toExponential(2)} of the short-range total`);
}

section('Tabulated kernel (Gaussian + exponential, sampled like a Monte Carlo table)');
{
  const alpha = 0.25, gamma = 29;
  const fn = (r) => 0.3 * Math.exp(-(r * r) / (alpha * alpha)) / (Math.PI * alpha * alpha) + 0.3 * Math.exp(-r / gamma) / (2 * Math.PI * gamma * gamma);
  const K = srCumulative(tableSplit(fn, 460), false);
  check('the Gaussian-sum fit is accepted', !!K.gaussFit, `fit error ${(100 * K.fitErr).toFixed(3)} % (limit ${(100 * FIT_TOL).toFixed(1)} %), ${K.gaussFit?.length} terms`);
  const { worst, n } = compare(K, shapes);
  check('fast path = quadrature within 0.1 % of the short-range total (on edges and beyond 1 nm)', worst < 1e-3, `${n} points, worst ${(100 * worst).toFixed(3)} %`);
}

section('A kernel no Gaussian sum can follow keeps the quadrature');
{
  const R0 = 50;
  const fn = (r) => (r < R0 ? 1 / (Math.PI * R0 * R0) : 0);
  const K = srCumulative(tableSplit(fn, 120), false);
  check('a top hat is refused (no fit, quadrature everywhere)', !K.gaussFit, `fit error ${(100 * (K.fitErr ?? NaN)).toFixed(2)} %`);
}
process.exitCode = summary('G2f short-range fast paths') ? 1 : 0;
