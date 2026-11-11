// DSW gate D6: the native KOH (kohtest.exe = the plugin's koh.cpp) against the page's level set
// (koh.js kohCompute), on the exact request the page sends (kohPayload, base64 and all). Then the
// engine's two paths: a step run with the native mask must leave the same grid as a step run in
// JS, and a mask of the wrong size must fall back to JS rather than etch the wrong voxels.
//   node test/gd6-koh-parity.mjs      (needs %TEMP%\ebw-dsw-stage\kohtest.exe from the bundle's build.ps1)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, section, summary } from './lib.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { kohSetup, kohCompute, kohPayload } from '../src/core/fab/koh.js';
import { kohForget } from '../src/core/fab/kohrun.js';

const TMP = process.env.TEMP || '.';
const EXE = path.join(TMP, 'ebw-dsw-stage', 'kohtest.exe');
if (!fs.existsSync(EXE)) { console.log(`GD6 KOH parity: SKIPPED — ${EXE} not built (run the bundle's test/build.ps1)`); process.exit(0); }

const prep = (w) => [{ type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } },
  { type: 'spinresist', params: { thickness: 100, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 0, sidewall: 90, scum: 0, clearFrac: 0.5, devTime: 60 } },
  { type: 'expose', params: { pattern: 'dots', dose: 900, pitch: 200, duty: 50, lineW: w, dotPitch: 400, dotDiam: 250, dotSlice: 0 } },
  { type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 0, clearFrac: 0.5, D100: 450, scum: 0 } },
  { type: 'etch_rie', params: { target: 'SI3N4', depth: 20, selectivity: 10 } }, { type: 'strip', params: {} }];
// the level set explicitly: 'auto' would give a 2D cut to Wulff–Jaccodine (kohrun.js), which has no native side
const KOH = { conc: 30, temp: 80, time: 10, method: 'levelset' };
const cases = [
  ['2D cut, 1000 columns of 5 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 5, nmVert: 2, w: 5000, d: 5, wfW: 5000, wfD: 1000, headroom: 150 }],
  ['3D block 60 x 60 x 10 nm, wafer rotated 20 deg', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 600, d: 600, wfW: 1000, wfD: 1000, headroom: 150, wafer: { surface: '100', flat: '110', rot: 20 } }],
  ['3D block on (110), with oxide', { si: 300, ox: 40, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 600, d: 600, wfW: 1000, wfD: 1000, headroom: 150, wafer: { surface: '110', flat: '1-12', rot: 0 } }],
];

// the request exactly as the page sends it, written for kohtest (whose reader mirrors plugin.cpp's)
function caseFile(P) {
  const b64 = (s) => Buffer.from(s, 'base64');
  const hdr = Buffer.alloc(16 + 17 * 8);
  [P.W, P.H, P.D, P.lutN].forEach((v, i) => hdr.writeInt32LE(v, 4 * i));
  [P.hx, P.hy, P.hz, P.timeS, P.coarseNm, P.rates.poly, P.rates.ox, P.rates.al, ...P.bx, ...P.bz, ...P.bu].forEach((v, i) => hdr.writeDoubleLE(v, 16 + 8 * i));
  return Buffer.concat([hdr, b64(P.lut), b64(P.slut), b64(P.codes)]);
}
const gridOf = (e) => Buffer.concat(e.state.grid.map((g) => Buffer.from(g)));

for (const [name, sub] of cases) {
  section(name);
  const e = createFabEngine();
  e.replay(sub, prep(250));
  const S = kohSetup(e.state, e._kohOpts(KOH));
  const P = kohPayload(S);
  const NF = S.W * S.H * S.D;
  check('the request survives its own encoding (codes and tables decode to what was sent)',
    Buffer.compare(Buffer.from(P.codes, 'base64'), Buffer.from(S.codes)) === 0 && Buffer.from(P.lut, 'base64').length === 4 * (P.lutN + 1) ** 2);
  const t0 = performance.now(); const js = kohCompute(S); const tJs = performance.now() - t0;
  const cf = path.join(TMP, 'gd6-case.bin'), mf = path.join(TMP, 'gd6-mask.bin');
  fs.writeFileSync(cf, caseFile(P));
  const nat = JSON.parse(execFileSync(EXE, [cf, mf]).toString());
  const mask = fs.readFileSync(mf);
  let diff = 0, etched = 0; for (let i = 0; i < NF; i++) { if (mask[i] !== js.mask[i]) diff++; if (js.mask[i]) etched++; }
  check(`same number of level-set steps (${js.steps})`, nat.steps === js.steps, `native ${nat.steps}`);
  check('the same voxels etched', diff === 0 && etched > 0, `${diff} of ${etched} differ`);
  console.log(`     ${S.W}x${S.H}x${S.D}: JavaScript ${(tJs / 1000).toFixed(2)} s, native ${nat.threads} threads ${(nat.ms / 1000).toFixed(2)} s -> ${(tJs / nat.ms).toFixed(1)}x`);

  // the engine's two paths leave the same sample
  const before = e.capture();
  // remembered KOH results (kohrun.js) are forgotten between the paths, or the second would reuse the first
  kohForget(); const rJs = e.run('etch_koh', KOH); const gJs = gridOf(e);
  e.restore(before); kohForget();
  const rNat = e.run('etch_koh', KOH, { kohMask: new Uint8Array(mask), kohSteps: nat.steps }); const gNat = gridOf(e);
  check('a step run with the native mask leaves the same grid as one run in JS', Buffer.compare(gJs, gNat) === 0 && rNat.ok && rJs.ok);
  const head = (m) => m.split(' Computed by ')[0];
  check('and reports the same message, naming where it ran', head(rNat.msg) === head(rJs.msg) && /Computed by level set on the native core/.test(rNat.msg) && /Computed by level set\./.test(rJs.msg), rNat.msg.split(' Computed by ')[1]);
  e.restore(before); kohForget();
  e.run('etch_koh', KOH, { kohMask: new Uint8Array(NF - 1) });
  check('a mask of the wrong size is ignored: the step falls back to JS', Buffer.compare(gridOf(e), gJs) === 0);
}
process.exitCode = summary('GD6 KOH parity') ? 1 : 0;
