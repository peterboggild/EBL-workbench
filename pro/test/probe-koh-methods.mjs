// KOH methods side by side on the g5i cases: the level set (koh.js), the arrival time (kohfast.js) and,
// in 2D, Wulff–Jaccodine (kohwj.js, when present). Profiles, the g5i measures, voxel differences, times.
//   node test/probe-koh-methods.mjs [2d|3d|all]
import { kohSetup, kohCompute } from '../src/core/fab/koh.js';
import { kohArrival } from '../src/core/fab/kohfast.js';
import { kohRateModel } from '../src/core/fab/crystal.js';
import { M } from '../src/core/fab/materials.js';

let wj = null;
try { wj = (await import('../src/core/fab/kohwj.js')).kohWulff2D; } catch { /* not yet */ }
const which = process.argv[2] || 'all';
const AIR = 0, NIT = M.SI3N4, SI = M.SI;
function block(W, H, D, hx, hy, fill) {
  const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [] };
  for (let z = 0; z < D; z++) { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fill((x + 0.5) * hx, (y + 0.5) * hy, (z + 0.5) * hx); s.grid.push(g); }
  return s;
}
const OPT = { isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false, AIR };
const R100 = kohRateModel(30, 70).nmPerS['100'];
const methods = { levelset: (S) => kohCompute(S), arrival: (S) => kohArrival(S), ...(wj ? { wulff: (S) => wj(S) } : {}) };

function profile2D(mask, s, top, hx, hy) {
  const W = s.W, yT = Math.round(top / hy), prof = [];
  for (let x = 0; x < W; x++) { let dd = 0; for (let y = yT; y < s.H; y++) { if (mask[y * W + x]) dd = (y + 1 - yT) * hy; else break; } prof.push(dd); }
  return prof;
}
function slotCase(name, wafer, az, depth100, slotNm, want) {
  const hx = 10, hy = 2, L = slotNm + 1200, top = 60, W = L / hx;
  const s = block(W, Math.round((top + 700) / hy), 1, hx, hy, (px, py) => (py > top ? SI : py > top - 20 ? (Math.abs(px - L / 2) <= slotNm / 2 ? AIR : NIT) : AIR));
  const S = kohSetup(s, { ...OPT, conc: 30, tempC: 70, timeS: depth100 / R100, wafer, azimuth: az });
  const out = {};
  for (const [m, fn] of Object.entries(methods)) {
    const t0 = Date.now(); const r = fn(S); const ms = Date.now() - t0;
    if (!r || !r.mask) { out[m] = { skip: true }; continue; }
    const prof = profile2D(r.mask, s, top, hx, hy);
    const edge = Math.round((L / 2 - slotNm / 2) / hx);
    let uc = 0; for (let x = edge - 1; x >= 0; x--) { if (prof[x] > 0) uc = (edge - x) * hx; else break; }
    const maxD = Math.max(...prof), xAt = (dd) => { for (let x = 0; x < W / 2; x++) if (prof[x] >= dd) return (x + 0.5) * hx; return NaN; };
    const ang = (Math.atan2(0.5 * maxD, xAt(0.75 * maxD) - xAt(0.25 * maxD)) * 180) / Math.PI;
    let etched = 0; for (const v of r.mask) etched += v;
    out[m] = { maxD, uc, ang, ms, etched, mask: r.mask, extra: r.iterations != null ? `${r.iterations} it` : r.steps != null ? `${r.steps} steps` : r.facets != null ? `${r.facets} facets` : '' };
  }
  const ref = out.levelset;
  console.log(`\n${name}   (expected: ${want})`);
  for (const [m, o] of Object.entries(out)) {
    if (o.skip) { console.log(`  ${m.padEnd(9)} —`); continue; }
    let diff = 0; for (let i = 0; i < o.mask.length; i++) if (o.mask[i] !== ref.mask[i]) diff++;
    console.log(`  ${m.padEnd(9)} depth ${String(o.maxD).padStart(4)} nm  walls ${o.ang.toFixed(1).padStart(5)}°  undercut ${String(o.uc).padStart(4)} nm  etched ${String(o.etched).padStart(6)} vox  differs from level set ${String(diff).padStart(5)} vox  ${String(o.ms).padStart(6)} ms  ${o.extra}`);
  }
}
if (which !== '3d') {
  slotCase('(100), 500 nm slot along <110>, 250 nm', { surface: '100', flat: '110' }, 0, 250, 500, 'depth 250, walls 54.7°, no undercut');
  slotCase('(100), 500 nm slot along <100>, 250 nm', { surface: '100', flat: '110' }, 45, 250, 500, 'walls 90°, undercut ≈ 250');
  slotCase('(110), 300 nm trench along <112>, 250 nm (100)', { surface: '110', flat: '1-12' }, 90, 250, 300, `walls 90°, depth ${((250 * 1.455) / 0.797).toFixed(0)}, no undercut`);
  slotCase('(100), 300 nm slot <110>, 400 nm: V-groove', { surface: '100', flat: '110' }, 0, 400, 300, 'V at 212 nm');
  slotCase('(100), 300 nm slot <110>, 800 nm: V over-etched', { surface: '100', flat: '110' }, 0, 800, 300, 'V at 212 + a few nm');
  slotCase('(111) wafer, 500 nm slot, 250 nm (100)', { surface: '111', flat: '1-10' }, 0, 250, 500, 'a few nm');
  slotCase('(100), slot rotated 20° from <110>, 250 nm', { surface: '100', flat: '110' }, 20, 250, 500, 'misaligned: wider, between the two');
}
if (which !== '2d') {
  const hx = 10, hy = 5, L = 800, W = L / hx, top = 50, r0 = 150;
  const shape = (open) => block(W, Math.round((top + 400) / hy), W, hx, hy, (px, py, pz) => (py > top ? SI : py > top - 20 ? (open(px - L / 2, pz - L / 2) ? AIR : NIT) : AIR));
  const yT = Math.round(top / hy), c = W / 2;
  for (const [name, open, depth, want] of [['3D round opening r 150, 400 nm', (x, z) => Math.hypot(x, z) <= r0, 400, 'reach 150 / 212 nm, apex 212 nm'], ['3D square island 300 nm, 60 nm', (x, z) => Math.max(Math.abs(x), Math.abs(z)) > r0, 60, 'Si under mask: edge ≈ 150, corner ≪ 212']]) {
    const s = shape(open);
    const S = kohSetup(s, { ...OPT, conc: 30, tempC: 70, timeS: depth / R100, wafer: { surface: '100', flat: '110' }, azimuth: 0 });
    console.log(`\n${name}   (expected: ${want})`);
    let ref = null;
    for (const [m, fn] of Object.entries(methods)) {
      if (m === 'wulff') continue;
      const t0 = Date.now(); const r = fn(S); const ms = Date.now() - t0;
      const at = (x, y, z) => r.mask[z * W * s.H + y * W + x];
      const air = (x, y, z) => s.grid[z][y * W + x] === AIR || at(x, y, z);
      const reach = (dx, dz) => { let last = 0; for (let k = 0; k < W; k++) { const x = Math.round(c + dx * k), z = Math.round(c + dz * k); if (x < 0 || z < 0 || x >= W || z >= W) break; if (air(x, yT, z)) last = k; } return last * hx * Math.hypot(dx, dz); };
      const under = (dx, dz) => { let k = 0; while (k < W) { const x = Math.round(c + dx * k), z = Math.round(c + dz * k); if (x >= W || z >= W || air(x, yT, z)) break; k++; } return k * hx * Math.hypot(dx, dz); };
      let dc = 0; for (let y = yT; y < s.H; y++) if (air(c, y, c)) dc = (y + 1 - yT) * hy;
      let diff = 0; if (ref) for (let i = 0; i < r.mask.length; i++) if (r.mask[i] !== ref[i]) diff++;
      if (!ref) ref = r.mask;
      const meas = name.includes('round') ? `reach ${reach(1, 0).toFixed(0)} / ${reach(Math.SQRT1_2, Math.SQRT1_2).toFixed(0)} nm, apex ${dc} nm` : `under mask: edge ${under(1, 0).toFixed(0)}, corner ${under(Math.SQRT1_2, Math.SQRT1_2).toFixed(0)} nm`;
      console.log(`  ${m.padEnd(9)} ${meas}   differs ${diff} vox   ${ms} ms   ${r.iterations != null ? r.iterations + ' it' : r.steps + ' steps'}`);
    }
  }
}
