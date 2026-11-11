// Pinhole in a mask over SiO2, isotropic etch: compare the etched region with the exact answer
// (every oxide point within d of the opening disc).   node test/probe-iso.mjs [nmLat] [nmVert] [depth]
import { isotropicEtch } from '../src/core/fab/fmm.js';
const hx = +(process.argv[2] || 10), hy = +(process.argv[3] || 2), d = +(process.argv[4] || 150);
const L = 600, W = Math.round(L / hx), D = W, oxT = 300, maskT = 20, air = 40;
const H = Math.round((air + maskT + oxT) / hy);
const yMask = Math.round(air / hy), yOx = Math.round((air + maskT) / hy);
const AIR = 0, MASK = 6, OX = 5;
const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [] };
const r0 = 30;                     // pinhole radius (nm)
const cx = L / 2, cz = L / 2;
for (let z = 0; z < D; z++) {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x + 0.5) * hx, pz = (z + 0.5) * hx;
    let m = AIR;
    if (y >= yOx) m = OX; else if (y >= yMask) m = Math.hypot(px - cx, pz - cz) <= r0 ? AIR : MASK;
    g[y * W + x] = m;
  }
  s.grid.push(g);
}
// the opening as voxelised: its disc radius on this grid
const t0 = Date.now();
isotropicEtch(s, (m) => m === OX, d);
const ms = Date.now() - t0;
// exact: an oxide cell centre is etched iff its distance to the disc (radius r0 at the oxide top) is ≤ d
let wrongIn = 0, wrongOut = 0, n = 0, maxErr = 0;
const topY = yOx * hy;
for (let z = 0; z < D; z++) for (let y = yOx; y < H; y++) for (let x = 0; x < W; x++) {
  const px = (x + 0.5) * hx, py = (y + 0.5) * hy, pz = (z + 0.5) * hx;
  const rho = Math.hypot(px - cx, pz - cz), dz = py - topY;
  const dist = Math.hypot(Math.max(0, rho - r0), dz);
  const etched = s.grid[z][y * W + x] === AIR;
  n++;
  if (etched !== dist <= d) { if (etched) wrongIn++; else wrongOut++; maxErr = Math.max(maxErr, Math.abs(dist - d)); }
}
// radius along a few directions from the opening edge (centre slice)
const zc = Math.floor(D / 2), xc = Math.floor(W / 2);
let depth = 0; for (let y = yOx; y < H; y++) if (s.grid[zc][y * W + xc] === AIR) depth = (y + 1) * hy - topY;
let wid = 0; for (let x = 0; x < W; x++) if (s.grid[zc][(yOx) * W + x] === AIR) wid++;
console.log(`grid ${W}x${H}x${D} (${hx} x ${hy} x ${hx} nm), depth ${d}: ${ms} ms`);
console.log(`centre depth ${depth.toFixed(1)} nm (exact ${d}), top opening width ${wid * hx} nm (exact ${2 * (r0 + d)})`);
console.log(`cells wrong: ${wrongIn} etched but outside, ${wrongOut} inside but not etched, of ${n}; worst |dist - d| among them ${maxErr.toFixed(2)} nm`);
// diagonal: along 45 deg down in the x-y plane from the opening edge
for (const deg of [0, 30, 45, 60, 80]) {
  const a = (deg * Math.PI) / 180; let rr = 0;
  for (let t = 0; t < 2 * d; t += 0.5) { const px = cx + r0 + t * Math.cos(a), py = topY + t * Math.sin(a); const x = Math.floor(px / hx), y = Math.floor(py / hy); if (x >= W || y >= H) break; if (s.grid[zc][y * W + x] === AIR) rr = t; }
  console.log(`  radius at ${deg} deg below the surface: ${rr.toFixed(1)} nm`);
}
