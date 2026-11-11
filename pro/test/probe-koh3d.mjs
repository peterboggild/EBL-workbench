// KOH in 3D on a (100) wafer: a round opening (radius 150 nm) in a nitride mask. After a long
// enough etch the pit is the inverted pyramid bounded by the four {111} planes tangent to the
// circle: a 300 × 300 nm square aligned to <110>, 212 nm deep, the mask undercut most along the
// diagonals.   node test/probe-koh3d.mjs [depth100] [hx] [hy] [rot] [shape=circle|square]
import { kohEtch } from '../src/core/fab/koh.js';
import { kohRateModel } from '../src/core/fab/crystal.js';
const depth = +(process.argv[2] || 400), hx = +(process.argv[3] || 10), hy = +(process.argv[4] || 5), rot = +(process.argv[5] || 0), shape = process.argv[6] || 'circle';
const L = 800, W = Math.round(L / hx), D = W, si = 400, mask = 20, air = 30, r0 = 150;
const H = Math.round((air + mask + si) / hy), WH = W * H;
const AIR = 0, NIT = 6, SI = 7, yM = Math.round(air / hy), yS = Math.round((air + mask) / hy);
const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [] };
for (let z = 0; z < D; z++) {
  const g = new Uint8Array(WH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x + 0.5) * hx - L / 2, pz = (z + 0.5) * hx - L / 2;
    const open = shape === 'circle' ? Math.hypot(px, pz) <= r0 : shape === 'island' ? Math.max(Math.abs(px), Math.abs(pz)) > r0 : Math.max(Math.abs(px), Math.abs(pz)) <= r0;
    g[y * W + x] = y >= yS ? SI : y >= yM ? (open ? AIR : NIT) : AIR;
  }
  s.grid.push(g);
}
const R100 = kohRateModel(30, 70).nmPerS['100'], t0 = Date.now();
const r = kohEtch(s, { conc: 30, tempC: 70, timeS: depth / R100, wafer: { surface: '100', flat: '110', rot }, azimuth: 0, AIR,
  isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false });
console.log(`${W}x${H}x${D}, ${r.steps} steps, ${((Date.now() - t0) / 1000).toFixed(1)} s, (100) depth ${depth} nm, ${shape} opening, wafer rotated ${rot}°`);
const etched = (x, y, z) => s.grid[z][y * W + x] === AIR;
// top Si row: extent of the cavity from the centre along x, along z and along the diagonal
const c = Math.floor(W / 2), yT = yS;
const reach = (dx, dz) => { let last = 0; for (let k = 0; k < W; k++) { const x = Math.round(c + dx * k), z = Math.round(c + dz * k); if (x < 0 || z < 0 || x >= W || z >= D) break; if (etched(x, yT, z)) last = k; } return last * hx * Math.hypot(dx, dz); };
console.log(`cavity at the Si surface reaches ${reach(1, 0).toFixed(0)} nm along x, ${reach(0, 1).toFixed(0)} along z, ${reach(Math.SQRT1_2, Math.SQRT1_2).toFixed(0)} along the diagonal (pyramid: 150, 150, 212)`);
let dmax = 0; for (let y = yS; y < H; y++) if (etched(c, y, c)) dmax = (y + 1 - yS) * hy;
console.log(`depth at the centre ${dmax} nm (pyramid apex 212)`);
// plan view of the top Si row
for (let z = 0; z < D; z += Math.max(1, Math.round(D / 40))) { let row = ''; for (let x = 0; x < W; x += Math.max(1, Math.round(W / 80))) row += etched(x, yT, z) ? ' ' : '#'; console.log(row); }
