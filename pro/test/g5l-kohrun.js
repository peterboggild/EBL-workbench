// Gate G5L — how a KOH step is computed (core/fab/kohrun.js, 2026-10-06): Wulff–Jaccodine for a 2D cut
// and for a 3D sample that is the same in every slice (along z or along x), the level set otherwise;
// 'levelset' and 'fast' on request; results remembered and reused, voxel for voxel.
//   node test/g5l-kohrun.js
import { check, section, summary } from './lib.js';
import { kohSetup } from '../src/core/fab/koh.js';
import { kohResult, kohForget, kohWulffAny } from '../src/core/fab/kohrun.js';
import { kohRateModel } from '../src/core/fab/crystal.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { M } from '../src/core/fab/materials.js';

const AIR = 0, NIT = M.SI3N4, SI = M.SI;
const R100 = kohRateModel(30, 70).nmPerS['100'];
function block(W, H, D, hx, hy, fill) {
  const s = { W, H, D, nmLat: hx, nmVert: hy, grid: [] };
  for (let z = 0; z < D; z++) { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fill((x + 0.5) * hx, (y + 0.5) * hy, (z + 0.5) * hx); s.grid.push(g); }
  return s;
}
const setup = (s, az, depth) => kohSetup(s, { conc: 30, tempC: 70, timeS: depth / R100, wafer: { surface: '100', flat: '110' }, azimuth: az, AIR, isAir: (m) => m === AIR, isSi: (m) => m === SI, isPoly: () => false, isOx: () => false, isAl: () => false });
const top = 60, L = 1400, hx = 10, hy = 4;
const slot = (c) => (py, open) => (py > top ? SI : py > top - 20 ? (open(c) ? AIR : NIT) : AIR);
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

section('Which method');
{
  kohForget();
  const cut = block(L / hx, 160, 1, hx, hy, (px, py) => slot(px)(py, (x) => Math.abs(x - L / 2) <= 250));
  const r = kohResult(setup(cut, 20, 250), 'auto');
  check('a 2D cut: Wulff–Jaccodine', r.how === 'wj' && r.along === 'cut', `${r.how} ${r.along}`);
  // a line along z: every slice the same
  const lineZ = block(L / hx, 160, 12, hx, hy, (px, py) => slot(px)(py, (x) => Math.abs(x - L / 2) <= 250));
  const rz = kohResult(setup(lineZ, 20, 250), 'auto');
  const WH = lineZ.W * lineZ.H;
  check('a 3D line along z: Wulff–Jaccodine on one slice, every slice the same as the 2D cut', rz.how === 'wj' && rz.along === 'z' && same(rz.mask.subarray(5 * WH, 6 * WH), r.mask), `${rz.how} ${rz.along}`);
  // a line along x: the cut runs along z, i.e. the same as a 2D cut rotated by 90°
  const Dz = L / hx, lineX = block(12, 160, Dz, hx, hy, (px, py, pz) => slot(pz)(py, (z) => Math.abs(z - L / 2) <= 250));
  const rx = kohResult(setup(lineX, 20, 250), 'auto');
  const cut90 = kohResult(setup(cut, 110, 250), 'auto');
  let agree = true;
  for (let y = 0; y < 160 && agree; y++) for (let z = 0; z < Dz; z++) if (rx.mask[z * 12 * 160 + y * 12 + 7] !== cut90.mask[y * Dz + z]) { agree = false; break; }
  check('a 3D line along x: Wulff–Jaccodine along z, the same as the 2D cut turned 90°', rx.how === 'wj' && rx.along === 'x' && agree, `${rx.how} ${rx.along}, agree ${agree}`);
  // a pit (not the same in any direction): the level set
  const pit = block(40, 80, 40, 10, 5, (px, py, pz) => (py > top ? SI : py > top - 20 ? (Math.hypot(px - 200, pz - 200) <= 100 ? AIR : NIT) : AIR));
  check('a 3D pit: not a line, so the level set', kohWulffAny(setup(pit, 0, 100)) === null && kohResult(setup(pit, 0, 100), 'auto').how === 'levelset');
  check("'levelset' on request, even for a cut", kohResult(setup(cut, 20, 250), 'levelset').how === 'levelset');
  const t0 = Date.now(); const std = kohResult(setup(lineZ, 0, 400), 'levelset'); const tStd = Date.now() - t0;
  const t1 = Date.now(); const fast = kohResult(setup(lineZ, 0, 400), 'fast'); const tFast = Date.now() - t1;
  let diff = 0, n = 0; for (let i = 0; i < std.mask.length; i++) { n += std.mask[i]; if (std.mask[i] !== fast.mask[i]) diff++; }
  check("'fast': the level set on a coarser cell — faster, close to the standard one", fast.how === 'fast' && tFast < tStd && diff / n < 0.08, `${tFast} ms vs ${tStd} ms, ${diff} of ${n} voxels differ`);
}
section('Remembered results');
{
  kohForget();
  const pit = block(40, 80, 40, 10, 5, (px, py, pz) => (py > top ? SI : py > top - 20 ? (Math.hypot(px - 200, pz - 200) <= 100 ? AIR : NIT) : AIR));
  const S = setup(pit, 0, 150);
  const t0 = Date.now(); const a = kohResult(S, 'auto'); const ta = Date.now() - t0;
  const t1 = Date.now(); const b = kohResult(setup(pit, 0, 150), 'auto'); const tb = Date.now() - t1;
  check('the same state and settings: the remembered result, voxel for voxel, at once', !a.reused && b.reused && same(a.mask, b.mask) && tb < ta / 3, `${ta} ms, then ${tb} ms`);
  const c = kohResult(setup(pit, 0, 151), 'auto');
  check('a different time: computed again', !c.reused);
  pit.grid[20][60 * 40 + 20] = AIR;
  check('a different sample (one voxel): computed again', !kohResult(setup(pit, 0, 150), 'auto').reused);
}
section('Through the engine: undo / replay reuse');
{
  kohForget();
  const eng = createFabEngine();
  eng.buildSubstrate({ siNm: 400, oxNm: 0, polyNm: 0, metNm: 0, headroomNm: 200, nmLat: 10, nmVert: 2, w: 1000, d: 20, wafer: { surface: '100', flat: '110' } });
  const flow = [
    { type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } },
    { type: 'etch_rie', params: { target: 'SI3N4', depth: 20, selectivity: 10, __mask: true } },
  ];
  const r1 = eng.run('etch_koh', { conc: 30, temp: 70, time: 30 });
  eng.buildSubstrate(eng.state.substrate);
  const r2 = eng.run('etch_koh', { conc: 30, temp: 70, time: 30 });
  check('a KOH step names its method; run again on the same state it is reused', /Computed by/.test(r1.msg) && /reused/.test(r2.msg) && !/reused/.test(r1.msg), `${r1.msg.split('Computed by')[1]} | ${r2.msg.split('Computed by')[1]}`);
  void flow;
}
process.exitCode = summary('G5L KOH method and reuse') ? 1 : 0;
