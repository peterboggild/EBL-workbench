// KOH in 2D: a slot in a Si3N4 mask on a silicon wafer, etched for the time a (100) surface
// needs to go down `depth` nm. Prints the profile, the wall angle and the undercut.
//   node test/probe-koh.mjs [surface] [flat] [azimuth] [depth] [hx] [hy] [slot]
import { kohEtch } from '../src/core/fab/koh.js';
import { kohRateModel } from '../src/core/fab/crystal.js';
const [surface = '100', flat = '110', az = '0', depth = '250', hxA = '10', hyA = '2', slotA = '500'] = process.argv.slice(2);
const hx = +hxA, hy = +hyA, slot = +slotA, L = slot + 1200, si = 700, mask = 20, air = 40;
const W = Math.round(L / hx), H = Math.round((air + mask + si) / hy), D = 1;
const AIR = 0, NIT = 6, SI = 7;
const yM = Math.round(air / hy), yS = Math.round((air + mask) / hy);
const g = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const px = (x + 0.5) * hx;
  g[y * W + x] = y >= yS ? SI : y >= yM ? (Math.abs(px - L / 2) <= slot / 2 ? AIR : NIT) : AIR;
}
const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [g] };
const R100 = kohRateModel(30, 70).nmPerS['100'];
const t0 = Date.now();
const r = kohEtch(s, { conc: 30, tempC: 70, timeS: +depth / R100, wafer: { surface, flat, rot: 0 }, azimuth: +az, AIR,
  isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false });
console.log(`${surface} wafer, flat ${flat}, sample azimuth ${az}°: ${W}x${H} cells, ${r.steps} steps, ${Date.now() - t0} ms, (100) depth ${r.depth100.toFixed(0)} nm`);
// depth profile: etched depth below the original Si top for each column
const topY = yS * hy, prof = [];
for (let x = 0; x < W; x++) { let d = 0; for (let y = yS; y < H; y++) { if (g[y * W + x] === AIR) d = (y + 1) * hy - topY; else break; } prof.push(d); }
const maxD = Math.max(...prof);
console.log(`max depth ${maxD.toFixed(0)} nm`);
// undercut: lateral extent of etched Si in the first Si row beyond the mask edge (left side)
const edgeL = Math.round((L / 2 - slot / 2) / hx);
let uc = 0; for (let x = edgeL - 1; x >= 0; x--) { let e = false; for (let y = yS; y < yS + 5; y++) if (g[y * W + x] === AIR) e = true; if (e) uc = (edgeL - x) * hx; else break; }
console.log(`undercut under the left mask edge ≈ ${uc} nm`);
// wall angle on the left: x at depths 25 % and 75 % of max
const xAt = (dd) => { for (let x = 0; x < W / 2; x++) if (prof[x] >= dd) return (x + 0.5) * hx; return NaN; };
const d1 = maxD * 0.25, d2 = maxD * 0.75, x1 = xAt(d1), x2 = xAt(d2);
console.log(`left wall: x ${x1} nm at depth ${d1.toFixed(0)}, x ${x2} nm at ${d2.toFixed(0)} → angle to the surface ${(Math.atan2(d2 - d1, x2 - x1) * 180 / Math.PI).toFixed(1)}°`);
// ASCII profile
const step = Math.max(1, Math.round(W / 100)), rows = 16;
for (let k = 0; k <= rows; k++) { const dd = (k / rows) * Math.max(maxD, 1); console.log(prof.filter((_, i) => i % step === 0).map((v) => (v >= dd ? ' ' : '#')).join('')); }
