// Gate GP1 — the Pro native core (native/core-main.cpp → desktop/bin/ebw-core.exe) against the page's
// JavaScript, through the Pro transport (desktop/core.mjs: binary wire messages over the core's pipes,
// typed arrays raw). The cases of the DSW parity gates gd2/gd4/gd5/gd6, which the core's sources come
// from: Monte Carlo batches, the short-range targets and operator rows and the global solve of the
// heavy course pattern, and KOH. Skips (passes) when the core is not built: node native/build.ps1.
//   node test/gp1-core.js
import fs from 'node:fs';
import path from 'node:path';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { startCore, CORE_EXE } from '../desktop/core.mjs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { toCSR } from '../src/core/exposure/srrows.js';
import { createTransport } from '../src/core/mc/transport.js';
import { transportPayload } from '../src/core/mc/result.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { kohSetup, kohCompute, kohPayload } from '../src/core/fab/koh.js';

if (!fs.existsSync(CORE_EXE)) { console.log(`GP1 Pro core: SKIPPED — ${CORE_EXE} not built (powershell -File native\\build.ps1)`); process.exit(0); }
const core = await startCore({ log: (s) => console.log('   ' + s) });
check('the core starts and says what it does', !!core && ['mcInit', 'mcBatches', 'srRows', 'pecSolve', 'kohEtch'].every((t) => core.supports.has(t)), core ? `${core.version}, ${core.limits.threads} threads, ${[...core.supports].join(' ')}` : 'no core');
if (!core) process.exit(summary('GP1 Pro core') ? 1 : 0);
const relMax = (a, b) => { let w = 0, s = 0; for (let i = 0; i < a.length; i++) { w = Math.max(w, Math.abs(a[i] - b[i])); s = Math.max(s, Math.abs(a[i])); } return s ? w / s : w; };
// what the page's srPayload builds, with its big arrays as typed arrays (the Pro transport sends them raw)
const typed = (p) => ({ ...p, pts: Float64Array.from(p.pts), polys: { off: Int32Array.from(p.polys.off), xy: Float64Array.from(p.polys.xy), dose: Float64Array.from(p.polys.dose), key: Int32Array.from(p.polys.key) } });

try {
  section('Monte Carlo: the same batches as JavaScript');
  for (const cfg of [{ E0: 100, layers: [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }], rMax: 2e5 }, { E0: 20, beamA: 5, layers: [{ mat: 'HSQ', thickness: 60 }, { mat: 'Au', thickness: Infinity }], rMax: 5e4 }]) {
    const t = createTransport(cfg);
    await core.request('mcInit', transportPayload(t));
    let same = 0, worst = 0;
    for (let b = 0; b < 8; b++) {
      const js = t.runBatch(20, 7, b), nv = await core.request('mcBatches', { perBatch: 20, seed: 7, from: b, count: 1, threads: 1 });
      let mx = 0;
      for (let k = 0; k < js.tally.length; k++) { const a = js.tally[k], c = nv.sum[k]; if (a || c) mx = Math.max(mx, Math.abs(a - c) / Math.max(Math.abs(a), Math.abs(c))); }
      if (js.bsCount === nv.bsCount && js.trCount === nv.trCount && js.steps === nv.steps && mx < 1e-9) same++;
      worst = Math.max(worst, mx);
    }
    check(`${cfg.E0} keV: 8 batches with the same trajectories as JS (steps, backscatter, tallies to 1e-9)`, same === 8, `${same}/8, worst tally ${worst.toExponential(1)}`);
    const a = await core.request('mcBatches', { perBatch: 200, seed: 7, from: 0, count: 16, threads: 1 });
    const b = await core.request('mcBatches', { perBatch: 200, seed: 7, from: 0, count: 16, threads: 0 });
    let diff = 0; for (let k = 0; k < a.sum.length; k++) if (a.sum[k] !== b.sum[k]) diff++;
    check(`${cfg.E0} keV: one thread and all threads give identical sums`, diff === 0 && a.n === b.n, `${diff} bins differ`);
  }

  const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
  const psf = demoProject().psf;
  for (const [name, opts] of [['contour fit', {}], ['control points', { fit: 'control' }], ['long range only', { range: 'long' }]]) {
    section(`Fractured correction of the heavy pattern, ${name}: targets, operator, solve`);
    let token = null, solved = false;
    await fractureCorrectAsync({ library, psf }, opts, null, async (req) => {
      if (req.kind === 'fracture') return null;
      if (req.kind === 'targets' || req.kind === 'sr') {
        const t0 = performance.now(); const local0 = req.local(); const tJs = performance.now() - t0;
        const local = req.kind === 'sr' ? toCSR(local0) : local0;
        const payload = createEngine({ library: req.library, psf: req.psf }).srPayload(req.pts, req.kind, (s) => s.fi, req.roi);
        if (!payload) { check(`${req.kind}: the core declines this kernel (the helpers take it)`, true); return local0; }
        const t1 = performance.now(); const nat = await core.request('srRows', typed(payload)); const tNat = performance.now() - t1;
        let worst = 0, scale = 0, mismatch = 0;
        if (req.kind === 'targets') { for (const v of local) scale = Math.max(scale, Math.abs(v)); for (let k = 0; k < local.length; k++) worst = Math.max(worst, Math.abs(local[k] - nat.values[k])); }
        else {
          for (const v of local.val) scale = Math.max(scale, Math.abs(v));
          for (let k = 0; k < req.pts.length; k++) {
            const A = new Map(); for (let q = local.ptr[k]; q < local.ptr[k + 1]; q++) A.set(local.idx[q], local.val[q]);
            const B = new Map(); for (let q = nat.ptr[k]; q < nat.ptr[k + 1]; q++) B.set(nat.idx[q], nat.val[q]);
            for (const [key, v] of A) { if (!B.has(key)) { if (Math.abs(v) > 1e-12 * scale) mismatch++; worst = Math.max(worst, Math.abs(v)); } else worst = Math.max(worst, Math.abs(v - B.get(key))); }
            for (const [key, v] of B) if (!A.has(key)) { if (Math.abs(v) > 1e-12 * scale) mismatch++; worst = Math.max(worst, Math.abs(v)); }
          }
          // keep the same operator in the core for the solve below
          token = (await core.request('srRows', { ...typed(payload), keep: true })).kept;
        }
        check(`${req.kind}: core = JavaScript (worst ${(worst / scale).toExponential(1)} of the largest, limit 1e-9)`, worst / scale < 1e-9 && mismatch === 0, `${req.pts.length.toLocaleString()} points${mismatch ? `, ${mismatch} keys on one side only` : ''}`);
        console.log(`     JavaScript one thread ${(tJs / 1000).toFixed(2)} s, core ${nat.threads} threads ${(tNat / 1000).toFixed(2)} s (transport included) → ${(tJs / tNat).toFixed(1)}×`);
        return local0;
      }
      if (req.kind === 'solve') {
        if (token == null) { check('the solve has the operator kept in the core', opts.range === 'long', 'no token'); if (opts.range !== 'long') return null; }
        const t0 = performance.now(); const js = req.local(); const tJs = performance.now() - t0;
        if (token == null) return js;
        const t1 = performance.now();
        const nat = await core.request('pecSolve', { token, prob: req.prob, pts: req.pts.xy || Float64Array.from(req.pts.flat()), lr: req.lr });
        const tNat = performance.now() - t1;
        let flips = 0; for (let i = 0; i < js.cls.length; i++) if (js.cls[i] !== nat.cls[i]) flips++;
        check(`solve: same iterations (${js.it}), classes, writing doses and delivered dose`, nat.it === js.it && flips === 0 && relMax(js.write, nat.write) < 1e-12 && relMax(js.gotQ, nat.gotQ) < 1e-9 && relMax(js.history, nat.history) < 1e-9,
          `it ${nat.it}, ${flips} class flips, write ${relMax(js.write, nat.write).toExponential(1)}, gotQ ${relMax(js.gotQ, nat.gotQ).toExponential(1)}`);
        console.log(`     JavaScript one thread ${(tJs / 1000).toFixed(2)} s, core ${nat.threads} threads ${(tNat / 1000).toFixed(2)} s → ${(tJs / tNat).toFixed(1)}×`);
        solved = true;
        return js;
      }
      return null;
    });
    if (opts.range !== 'long') check('the correction handed its solve over', solved);
  }

  section('KOH: the level set, codes as base64 (the page today) and raw');
  const eng = createFabEngine();
  eng.buildSubstrate({ siNm: 300, oxNm: 0, polyNm: 0, metNm: 0, headroomNm: 150, nmLat: 10, nmVert: 2, w: 600, d: 600, wfW: 1000, wfD: 1000, wafer: { surface: '100', flat: '110', rot: 20 } });
  for (const st of [{ type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } }]) eng.run(st.type, st.params);
  // open a 300 nm round hole in the nitride, by hand (the parity, not the lithography, is under test)
  const s = eng.state, W = s.W, H = s.H, nitTop = (() => { for (let y = 0; y < H; y++) if (s.grid[0][y * W] !== 0) return y; return 0; })();
  for (let z = 0; z < s.D; z++) for (let y = nitTop; y < nitTop + Math.round(20 / s.nmVert); y++) for (let x = 0; x < W; x++) if (Math.hypot((x - W / 2) * s.nmLat, (z - s.D / 2) * s.nmLat) < 150) s.grid[z][y * W + x] = 0;
  const S = eng.kohPrepare({ conc: 30, temp: 80, time: 10 });
  const t0 = performance.now(); const js = kohCompute(S); const tJs = performance.now() - t0;
  const pay = kohPayload(S);
  const t1 = performance.now(); const nb = await core.request('kohEtch', pay); const tB = performance.now() - t1;
  const raw = { ...pay, lut: S.model.lut, slut: S.model.slut, codes: S.codes };
  const t2 = performance.now(); const nr = await core.request('kohEtch', raw); const tR = performance.now() - t2;
  const diff = (m) => { let d = 0; for (let i = 0; i < m.length; i++) if (m[i] !== js.mask[i]) d++; return d; };
  let n = 0; for (const v of js.mask) n += v;
  check(`base64 request: the same steps (${js.steps}) and voxels`, nb.steps === js.steps && diff(nb.mask) === 0, `steps ${nb.steps}, ${diff(nb.mask)} of ${n} differ`);
  check('raw request: the same', nr.steps === js.steps && diff(nr.mask) === 0, `steps ${nr.steps}, ${diff(nr.mask)} differ`);
  console.log(`     ${S.W}×${S.H}×${S.D}: JavaScript ${(tJs / 1000).toFixed(2)} s, core ${nr.threads} threads ${(tR / 1000).toFixed(2)} s raw / ${(tB / 1000).toFixed(2)} s base64 → ${(tJs / tR).toFixed(1)}×`);

  section('Robustness');
  let err = '';
  try { await core.request('kohEtch', { ...raw, codes: S.codes.subarray(0, 10) }); } catch (e) { err = e.message; }
  check('a malformed request is refused with a message, and the core goes on', /wrong size/.test(err) && (await core.request('echo', { n: 2 })).data.length === 2, err);
} catch (e) {
  check('the gate ran to the end', false, e.stack);
} finally { core.close(); }
process.exitCode = summary('GP1 Pro core') ? 1 : 0;
