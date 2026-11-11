// Gate G5i — etching physics in Fab Studio (2026-10-03).
//   Isotropic (BHF, O₂ plasma): the etched region is every target point whose geodesic distance
//   through the target to the wetted surface is at most the depth — a pinhole gives a hemisphere,
//   a buried obstacle is etched around, a sealed void opens and etches from its own walls.
//   KOH: orientation-dependent rates from Sato et al. (1998) on a wafer of chosen orientation —
//   {111} walls at 54.74° on (100), vertical {100} walls 45° off, vertical {111} walls on (110),
//   self-limiting V-grooves, a round opening etched into the circumscribing square pyramid,
//   convex corners attacked.   node test/g5i-etch.js
import { check, section, summary } from './lib.js';
import { isotropicEtch } from '../src/core/fab/fmm.js';
import { kohEtch } from '../src/core/fab/koh.js';
import { kohRateModel, waferBasis, dirLabel, SATO_KOH } from '../src/core/fab/crystal.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { M } from '../src/core/fab/materials.js';

const AIR = 0, NIT = M.SI3N4, OX = M.SIO2, SI = M.SI;

// a voxel block: fill(px, py, pz) → material, px/pz lateral nm from the left/front, py nm down
function block(W, H, D, hx, hy, fill) {
  const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [] };
  for (let z = 0; z < D; z++) { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fill((x + 0.5) * hx, (y + 0.5) * hy, (z + 0.5) * hx); s.grid.push(g); }
  return s;
}

section('Isotropic etch: geodesic front');
{
  // pinhole r0 = 30 nm in a 20 nm mask over 300 nm oxide, 10 × 2 × 10 nm voxels, depth 150 nm
  const hx = 10, hy = 2, L = 600, W = L / hx, top = 60, r0 = 30, d = 150;
  const s = block(W, Math.round((top + 300) / hy), W, hx, hy, (px, py, pz) => (py > top ? OX : py > top - 20 ? (Math.hypot(px - L / 2, pz - L / 2) <= r0 ? AIR : NIT) : AIR));
  const t0 = Date.now();
  isotropicEtch(s, (m) => m === OX, d);
  let wrong = 0, worst = 0, n = 0;
  const W2 = s.W;
  for (let z = 0; z < s.D; z++) for (let y = 0; y < s.H; y++) for (let x = 0; x < W2; x++) {
    const py = (y + 0.5) * hy;
    if (py <= top) continue;
    const px = (x + 0.5) * hx, pz = (z + 0.5) * hx, dist = Math.hypot(Math.max(0, Math.hypot(px - L / 2, pz - L / 2) - r0), py - top);
    n++;
    if ((s.grid[z][y * W2 + x] === AIR) !== dist <= d) { wrong++; worst = Math.max(worst, Math.abs(dist - d)); }
  }
  check('a pinhole etches a hemisphere: every oxide voxel within one lateral voxel of the exact surface (distance ≤ d from the opening disc)', worst <= hx, `${wrong} of ${n} voxels on the wrong side, all within ${worst.toFixed(1)} nm of the surface; ${Date.now() - t0} ms`);
  const zc = s.D / 2, xc = W / 2, rAt = (deg) => { const a = (deg * Math.PI) / 180; let r = 0; for (let t = 0; t < 2 * d; t += 0.5) { const x = Math.floor((L / 2 + r0 + t * Math.cos(a)) / hx), y = Math.floor((top + t * Math.sin(a)) / hy); if (x >= W || y >= s.H) break; if (s.grid[zc][y * W + x] === AIR) r = t; } return r; };
  const r0d = rAt(0), r45 = rAt(45), r80 = rAt(80);
  check('the undercut equals the depth along the surface, along 45° and straight down (city-block peel would give 106 nm at 45°)', Math.abs(r0d - d) <= hx && Math.abs(r45 - d) <= hx && Math.abs(r80 - d) <= hx, `${r0d.toFixed(0)} / ${r45.toFixed(0)} / ${r80.toFixed(0)} nm for ${d}`);
  void xc;
}
{
  // a buried Si3N4 bar under a slit: the oxide right under the bar is reached only around it
  const hx = 2, hy = 2, L = 400, W = L / hx, top = 40;
  const s = block(W, Math.round((top + 300) / hy), 1, hx, hy, (px, py) => {
    if (py <= top - 10) return AIR;
    if (py <= top) return Math.abs(px - L / 2) <= 10 ? AIR : NIT;
    if (py > top + 20 && py <= top + 30 && Math.abs(px - L / 2) <= 60) return NIT;   // the bar, 120 nm wide, 20 nm below the oxide top
    return OX;
  });
  isotropicEtch(s, (m) => m === OX, 90);
  const at = (px, py) => s.grid[0][Math.floor(py / hy) * W + Math.floor(px / hx)];
  // straight down from the slit, 50 nm below the oxide top (just under the bar): 50 nm away in a straight
  // line, but around the bar the path is ≥ 2·√(50² + 20²) ≈ 108 nm > 90 → must stay oxide
  check('a buried obstacle is etched around, not through: oxide just under the bar survives a 90 nm etch', at(L / 2, top + 34) === OX, `material at 34 nm below the top under the slit: ${at(L / 2, top + 34) === OX ? 'SiO₂' : 'etched'}`);
  check('… while oxide beside the bar at the same depth is reached (path ≈ 75 nm)', at(L / 2 - 64, top + 34) === AIR);
}
{
  // a sealed void 60 nm below a slit: the front opens it at 50 nm and etches on from its walls
  const hx = 2, hy = 2, L = 400, W = L / hx, top = 40;
  const s = block(W, Math.round((top + 300) / hy), 1, hx, hy, (px, py) => {
    if (py <= top - 10) return AIR;
    if (py <= top) return Math.abs(px - L / 2) <= 6 ? AIR : NIT;
    if (py > top + 50 && py <= top + 70 && Math.abs(px - L / 2) <= 100) return AIR;   // the void
    return OX;
  });
  isotropicEtch(s, (m) => m === OX, 80);
  const at = (px, py) => s.grid[0][Math.floor(py / hy) * W + Math.floor(px / hx)];
  // 20 nm below the void's far end: unreachable from the slit (> 100 nm) but 20 nm from the opened void
  check('a sealed void fills when the front reaches it and etches on from its own walls', at(L / 2 + 90, top + 88) === AIR && at(L / 2 + 90, top + 104) === OX, `20 nm under the void's end: ${at(L / 2 + 90, top + 88) === AIR ? 'etched' : 'oxide'}; 36 nm under it: ${at(L / 2 + 90, top + 104) === OX ? 'oxide' : 'etched'}`);
}

section('KOH: Sato rates and the wafer');
{
  const m = kohRateModel(30, 70, SATO_KOH, 0);
  let worst = 0;
  for (const [k, [mi, r]] of Object.entries(SATO_KOH.rates)) worst = Math.max(worst, Math.abs((m.R(...mi) * 60) / 1000 - r[0]) / r[0]);
  check('the rate model returns Sato’s 30 % / 70 °C table at every measured family', worst < 0.01, `worst ${(100 * worst).toFixed(2)} %`);
  const m80 = kohRateModel(30, 80);
  check('Arrhenius: (100) at 80 °C is exp(0.595 eV/k·(1/343 − 1/353)) × the 70 °C rate', Math.abs(m80.nmPerS['100'] / m.nmPerS['100'] - Math.exp((0.595 / 8.617333e-5) * (1 / 343.15 - 1 / 353.15))) < 1e-6, `${((m80.nmPerS['100'] * 60) / 1000).toFixed(3)} µm/min`);
  const m40 = kohRateModel(40, 70, SATO_KOH, 0);
  check('40 % KOH uses the 40 % column', Math.abs((m40.R(1, 1, 0) * 60) / 1000 - 1.294) < 1e-3);
  const b = waferBasis({ surface: '100', flat: '110', rot: 0 }, 0), b45 = waferBasis({ surface: '100', flat: '110', rot: 0 }, 45), r30 = waferBasis({ surface: '100', flat: '110', rot: 30 }, 30);
  check('(100) wafer, flat ∥ layout x: the sample x is [110], z is [−110], up is [001]; a 45° sample runs along <100>; rotating the wafer with the sample changes nothing', dirLabel(b.x) === '[1 1 0]' && dirLabel(b.z) === '[-1 1 0]' && dirLabel(b.up) === '[0 0 1]' && dirLabel(b45.x) === '[0 1 0]' && dirLabel(r30.x) === '[1 1 0]', `${dirLabel(b.x)} ${dirLabel(b.z)} ${dirLabel(b.up)} · 45°: ${dirLabel(b45.x)} · both 30°: ${dirLabel(r30.x)}`);
}

// a slot in a nitride mask on Si, 10 × 2 nm voxels; returns the profile
function slot(wafer, az, depth100, slotNm) {
  const hx = 10, hy = 2, L = slotNm + 1200, top = 60, W = L / hx;
  const s = block(W, Math.round((top + 700) / hy), 1, hx, hy, (px, py) => (py > top ? SI : py > top - 20 ? (Math.abs(px - L / 2) <= slotNm / 2 ? AIR : NIT) : AIR));
  const R100 = kohRateModel(30, 70).nmPerS['100'];
  const r = kohEtch(s, { conc: 30, tempC: 70, timeS: depth100 / R100, wafer, azimuth: az, AIR, isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false });
  const yT = Math.round(top / hy), prof = [];
  for (let x = 0; x < W; x++) { let dd = 0; for (let y = yT; y < s.H; y++) { if (s.grid[0][y * W + x] === AIR) dd = (y + 1 - yT) * hy; else break; } prof.push(dd); }
  const edge = Math.round((L / 2 - slotNm / 2) / hx);
  let uc = 0; for (let x = edge - 1; x >= 0; x--) { if (prof[x] > 0) uc = (edge - x) * hx; else break; }
  const maxD = Math.max(...prof), xAt = (dd) => { for (let x = 0; x < W / 2; x++) if (prof[x] >= dd) return (x + 0.5) * hx; return NaN; };
  const ang = (Math.atan2(0.5 * maxD, xAt(0.75 * maxD) - xAt(0.25 * maxD)) * 180) / Math.PI;
  return { maxD, uc, ang, ms: r.steps };
}

section('KOH: profiles (2D, 10 × 2 nm voxels)');
{
  const a = slot({ surface: '100', flat: '110' }, 0, 250, 500);
  check('(100), slot along <110>: flat bottom at the (100) depth, {111} walls at 54.74°, no undercut', Math.abs(a.maxD - 250) <= 4 && Math.abs(a.ang - 54.74) <= 4 && a.uc <= 10, `depth ${a.maxD} nm, walls ${a.ang.toFixed(1)}°, undercut ${a.uc} nm`);
  const b = slot({ surface: '100', flat: '110' }, 45, 250, 500);
  check('(100), slot along <100>: vertical {100} walls, undercut ≈ the depth', Math.abs(b.ang - 90) <= 3 && Math.abs(b.uc - 250) <= 20, `walls ${b.ang.toFixed(1)}°, undercut ${b.uc} nm`);
  const c = slot({ surface: '110', flat: '1-12' }, 90, 250, 300);
  const want110 = (250 * 1.455) / 0.797;
  check('(110), trench along <112>: vertical {111} walls, depth at the (110) rate, no undercut', Math.abs(c.ang - 90) <= 3 && Math.abs(c.maxD - want110) <= 10 && c.uc <= 10, `walls ${c.ang.toFixed(1)}°, depth ${c.maxD} nm (${want110.toFixed(0)}), undercut ${c.uc} nm`);
  const v1 = slot({ surface: '100', flat: '110' }, 0, 400, 300), v2 = slot({ surface: '100', flat: '110' }, 0, 800, 300);
  const vx = 150 * Math.tan((54.7356 * Math.PI) / 180);
  // a V keeps deepening at R(111)·√3 (≈ 9 nm over the second 400 nm here); the scheme adds 10–20 nm more
  check('(100), 300 nm slot: the V self-limits at w/2·tan 54.74° = 212 nm; over-etched 2× it deepens only slowly (R(111)·√3 plus a few voxels)', Math.abs(v1.maxD - vx) <= 20 && v2.maxD - vx <= 45, `${v1.maxD} nm, then ${v2.maxD} nm (exact ${vx.toFixed(0)})`);
  const e = slot({ surface: '111', flat: '1-10' }, 0, 250, 500);
  check('(111) wafer: the surface is the slow plane, a few nm in the time (100) etches 250 nm', e.maxD <= 6, `${e.maxD} nm`);
}

section('KOH: 3D (10 × 5 × 10 nm voxels)');
{
  // a round opening (r 150 nm) on (100): after a long etch the circumscribing square pyramid
  const hx = 10, hy = 5, L = 800, W = L / hx, top = 50, r0 = 150;
  const shape = (open) => block(W, Math.round((top + 400) / hy), W, hx, hy, (px, py, pz) => (py > top ? SI : py > top - 20 ? (open(px - L / 2, pz - L / 2) ? AIR : NIT) : AIR));
  const R100 = kohRateModel(30, 70).nmPerS['100'];
  const opts = (t) => ({ conc: 30, tempC: 70, timeS: t / R100, wafer: { surface: '100', flat: '110' }, azimuth: 0, AIR, isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false });
  const s = shape((x, z) => Math.hypot(x, z) <= r0);
  const t0 = Date.now();
  kohEtch(s, opts(400));
  const yT = Math.round(top / hy), c = W / 2;
  const reach = (dx, dz) => { let last = 0; for (let k = 0; k < W; k++) { const x = Math.round(c + dx * k), z = Math.round(c + dz * k); if (x < 0 || z < 0 || x >= W || z >= W) break; if (s.grid[z][yT * W + x] === AIR) last = k; } return last * hx * Math.hypot(dx, dz); };
  const rx = reach(1, 0), rd = reach(Math.SQRT1_2, Math.SQRT1_2);
  let dc = 0; for (let y = yT; y < s.H; y++) if (s.grid[c][y * W + c] === AIR) dc = (y + 1 - yT) * hy;
  check('a round opening becomes the square pyramid circumscribing it: reach 150 nm along <110>, 212 nm along the diagonal, apex 212 nm deep', Math.abs(rx - 150) <= 20 && Math.abs(rd - 212) <= 30 && Math.abs(dc - 212) <= 20, `${rx.toFixed(0)} / ${rd.toFixed(0)} nm, apex ${dc} nm; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // a square island (mask 300 × 300 nm): its convex corners are undercut by the fast planes
  const isl = shape((x, z) => Math.max(Math.abs(x), Math.abs(z)) > r0);
  kohEtch(isl, opts(60));
  const under = (dx, dz) => { let k = 0; while (k < W && isl.grid[Math.round(c + dz * k)]?.[yT * W + Math.round(c + dx * k)] === SI) k++; return k * hx * Math.hypot(dx, dz); };
  const ex = under(1, 0), ed = under(Math.SQRT1_2, Math.SQRT1_2);
  check('a square island loses its corners (convex-corner undercut) much more than its <110> edges', 150 - ex <= 20 && 212 - ed >= 50, `silicon under the mask reaches ${ex.toFixed(0)} nm (edge, 150) and ${ed.toFixed(0)} nm (corner, 212)`);
}

section('KOH through the engine (a recipe, the wafer on the substrate)');
{
  const recipe = (wafer, azimuth) => ({
    substrate: { si: 400, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 1000, d: 10, wfW: 1500, wfD: 1000, headroom: 150, wafer, azimuth },
    steps: [{ type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } },
      { type: 'spinresist', params: { thickness: 100, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 0, sidewall: 90, scum: 0, clearFrac: 0.5, devTime: 60 } },
      { type: 'expose', params: { pattern: 'iso_trench', dose: 900, pitch: 200, duty: 50, lineW: 300, dotPitch: 300, dotDiam: 80, dotSlice: 0 } },
      { type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 0, clearFrac: 0.5, D100: 450, scum: 0 } },
      { type: 'etch_rie', params: { target: 'SI3N4', depth: 20, selectivity: 10 } },
      { type: 'strip', params: {} },
      { type: 'etch_koh', params: { conc: 30, temp: 70, time: 30 } }],
  });
  const run = (w, az) => { const e = createFabEngine(); const f = e.replay(recipe(w, az).substrate, recipe(w, az).steps); const st = e.state; let air = 0; for (const g of st.grid) for (let i = 0; i < g.length; i++) if (g[i] === M.AIR) air++; return { ok: f.every((x) => x.ok), msg: f[f.length - 1].msg, air, wafer: st.substrate.wafer }; };
  const a = run({ surface: '100', flat: '110', rot: 0 }, 0), b = run({ surface: '100', flat: '110', rot: 45 }, 0);
  check('a recipe with an etch_koh step replays; the message reports the rates', a.ok && /\(111\) 0\.0\d µm\/min/.test(a.msg), a.msg.slice(0, 170));
  check('the substrate carries the wafer, and rotating it by 45° changes the result (vertical walls instead of {111})', a.wafer.surface === '100' && b.air > a.air, `etched voxels: ${a.air} aligned, ${b.air} rotated 45°`);
}

process.exitCode = summary('G5i etching physics') ? 1 : 0;
