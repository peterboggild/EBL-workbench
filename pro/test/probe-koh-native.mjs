// KOH: JS level set vs the DSW core's koh.cpp on the same inputs — differing voxels and time.
//   node test/probe-koh-native.mjs <kohtest.exe>
import { createFabEngine } from '../src/core/fab/engine.js';
import { kohSetup, kohCompute } from '../src/core/fab/koh.js';
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os'; import path from 'node:path';
const EXE = process.argv[2];
const steps = (w) => [{ type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } },
  { type: 'spinresist', params: { thickness: 100, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 0, sidewall: 90, scum: 0, clearFrac: 0.5, devTime: 60 } },
  { type: 'expose', params: { pattern: 'dots', dose: 900, pitch: 200, duty: 50, lineW: w, dotPitch: 400, dotDiam: 250, dotSlice: 0 } },
  { type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 0, clearFrac: 0.5, D100: 450, scum: 0 } },
  { type: 'etch_rie', params: { target: 'SI3N4', depth: 20, selectivity: 10 } }, { type: 'strip', params: {} }];
let captured = null;
for (const [label, sub, wafer] of [
  ['2D cut 2000 columns x 5 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 5, nmVert: 2, w: 10000, d: 5, wfW: 10000, wfD: 1000, headroom: 150 }, null],
  ['3D 100 x 100 x 10 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 1000, d: 1000, wfW: 1500, wfD: 1500, headroom: 150 }, null],
  ['3D 100 x 100, wafer rotated 20 deg', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 1000, d: 1000, wfW: 1500, wfD: 1500, headroom: 150, wafer: { surface: '100', flat: '110', rot: 20 } }, 1],
  ['3D 200 x 200 x 10 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 2000, d: 2000, wfW: 2500, wfD: 2500, headroom: 150 }, null],
]) {
  const e = createFabEngine();
  e.replay(sub, steps(250));
  // capture the setup the engine builds, without letting it etch
  const s = e.state;
  const opts = e._kohOpts ? e._kohOpts({ conc: 30, temp: 80, time: 10 }) : null;
  if (!opts) { console.log('engine has no _kohOpts hook'); process.exit(1); }
  const S = kohSetup(s, opts);
  const t0 = Date.now(); const js = kohCompute(S); const tJs = Date.now() - t0;
  const L = (S.model.N + 1) ** 2, NF = S.W * S.H * S.D;
  const hdr = Buffer.alloc(16 + 17 * 8);
  [S.W, S.H, S.D, S.model.N].forEach((v, i) => hdr.writeInt32LE(v, 4 * i));
  [S.hx, S.hy, S.hz, S.timeS, S.coarseNm, S.rates.poly, S.rates.ox, S.rates.al, ...S.basis.x, ...S.basis.z, ...S.basis.up].forEach((v, i) => hdr.writeDoubleLE(v, 16 + 8 * i));
  const buf = Buffer.concat([hdr, Buffer.from(S.model.lut.buffer, S.model.lut.byteOffset, 4 * L), Buffer.from(S.model.slut.buffer, S.model.slut.byteOffset, 4 * L), Buffer.from(S.codes)]);
  const cf = path.join(os.tmpdir(), 'koh-case.bin'), mf = path.join(os.tmpdir(), 'koh-mask.bin');
  writeFileSync(cf, buf);
  const r = JSON.parse(execFileSync(EXE, [cf, mf]).toString());
  const m = readFileSync(mf);
  let diff = 0, etched = 0; for (let i = 0; i < NF; i++) { if (m[i] !== js.mask[i]) diff++; if (js.mask[i]) etched++; }
  const r1 = JSON.parse(execFileSync(EXE, [cf, mf, '1']).toString());
  console.log(`${label}: ${S.W}x${S.H}x${S.D}; JS ${(tJs / 1000).toFixed(2)} s (${js.steps} steps); C++ ${(r.ms / 1000).toFixed(2)} s on ${r.threads} threads (${r.steps} steps), ${(r1.ms / 1000).toFixed(2)} s on 1; ${diff} of ${etched} etched voxels differ`);
}
