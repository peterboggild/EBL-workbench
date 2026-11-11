// KOH methods prototype: the 2D test geometries (shared by the page and by node probes).
// A cut through a nitride hard mask on silicon: openings, an optional RIE trench under each, a voxel grid.
import { kohSetup, kohCompute } from '../../src/core/fab/koh.js';
import { kohArrival } from '../../src/core/fab/kohfast.js';
import { kohWulff2D } from '../../src/core/fab/kohwj.js';
import { kohRateModel } from '../../src/core/fab/crystal.js';
import { M } from '../../src/core/fab/materials.js';

export const AIR = 0, NIT = M.SI3N4, SI = M.SI;

// p: {surface, flat, azimuth, open (nm), gap (nm, between two openings; 0 = one), trench (nm RIE depth),
//     depth100 (nm of (100) — the etch time), hx, hy, conc, tempC, L (sample width, nm; default: room to spare)}
export function buildCase(p) {
  const hx = p.hx || 10, hy = p.hy || 2, top = 60, maskT = 20;
  const opens = p.gap > 0 ? [-(p.gap / 2 + p.open), p.gap / 2] : [-p.open / 2];      // left edges (centre at 0)
  const span = (p.gap > 0 ? 2 * p.open + p.gap : p.open) + 2 * Math.max(500, 1.6 * (p.depth100 || 0));
  const L = p.L ? Math.round(p.L / hx) * hx : Math.ceil(span / hx / 2) * 2 * hx, W = L / hx;   // p.L: the sample width
  const deep = Math.max(500, 1.4 * (p.depth100 || 0) + (p.trench || 0) + 100);
  const H = Math.round((top + deep) / hy);
  const inOpen = (px) => opens.some((a) => px - L / 2 >= a && px - L / 2 <= a + p.open);
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x + 0.5) * hx, py = (y + 0.5) * hy;
    g[y * W + x] = py > top ? (inOpen(px) && py < top + (p.trench || 0) ? AIR : SI) : py > top - maskT ? (inOpen(px) ? AIR : NIT) : AIR;
  }
  const s = { W, H, D: 1, nmLat: hx, nmVert: hy, grid: [g] };
  const R100 = kohRateModel(p.conc || 30, p.tempC || 70).nmPerS['100'];
  const S = kohSetup(s, {
    isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false, AIR,
    conc: p.conc || 30, tempC: p.tempC || 70, timeS: (p.depth100 || 0) / R100, wafer: { surface: p.surface || '100', flat: p.flat || '110' }, azimuth: +p.azimuth || 0,
  });
  return { s, S, W, H, hx, hy, L, top, maskT, opens, R100 };
}

export const METHODS = {
  levelset: { label: 'Level set (current)', run: (S) => kohCompute(S) },
  wulff: { label: 'Wulff–Jaccodine (2D, exact facets)', run: (S) => kohWulff2D(S) },
  arrival: { label: 'Arrival time (tried; fails the V-groove)', run: (S) => kohArrival(S) },
};

// depth at the centre of the (first) opening, wall angle and undercut on its left side
export function measure(c, mask) {
  const { W, H, hx, hy, top, L, opens } = c, g = c.s.grid[0], yT = Math.round(top / hy);
  const etched = (x, y) => g[y * W + x] === AIR || (mask && mask[y * W + x]);
  const prof = [];
  for (let x = 0; x < W; x++) { let d = 0; for (let y = yT; y < H; y++) { if (etched(x, y)) d = (y + 1 - yT) * hy; else break; } prof.push(d); }
  const edge = Math.round((L / 2 + opens[0]) / hx);
  let uc = 0; for (let x = edge - 1; x >= 0; x--) { if (prof[x] > 0) uc = (edge - x) * hx; else break; }
  const mid = Math.round((L / 2 + opens[0] + (opens.length > 1 ? 0 : 0)) / hx + (opens.length > 1 ? 0 : 0));
  const xc = opens.length > 1 ? Math.round((L / 2 + opens[0]) / hx + 0) : Math.round(W / 2);
  const depth = Math.max(...prof.slice(Math.max(0, xc - 3), xc + Math.round((opens.length > 1 ? 1 : 0)) + 4), prof[Math.round(W / 2)]);
  const maxD = Math.max(...prof);
  const xAt = (dd) => { for (let x = 0; x < W / 2; x++) if (prof[x] >= dd) return (x + 0.5) * hx; return NaN; };
  const ang = maxD > 0 ? (Math.atan2(0.5 * maxD, xAt(0.75 * maxD) - xAt(0.25 * maxD)) * 180) / Math.PI : NaN;
  void mid; void depth;
  return { maxD, uc, ang };
}
