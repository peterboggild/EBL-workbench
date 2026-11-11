// DSW gate D4: the native short-range core (srtest.exe = the plugin's sr.cpp) against the page's
// JavaScript, on the exact requests a correction of the heavy course pattern makes: the targets
// (short-range dose of the design at ~200 000 points) and the operator rows (fragment by fragment).
// Default PSF (exact Gaussian terms) and, if present, the Monte Carlo table PSF (accepted fit).
//   node test/gd4-sr-parity.mjs      (needs %TEMP%\ebw-dsw-stage\srtest.exe from the bundle's build.ps1)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { demoProject } from '../src/core/project.js';
import { toCSR } from '../src/core/exposure/srrows.js';

const TMP = process.env.TEMP || '.';
const EXE = path.join(TMP, 'ebw-dsw-stage', 'srtest.exe');
if (!fs.existsSync(EXE)) { console.log(`GD4 SR parity: SKIPPED — ${EXE} not built (run the bundle's test/build.ps1)`); process.exit(0); }
const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const psfs = [['default PSF', demoProject().psf]];
const mcFile = path.join(TMP, 'ebw-mcpsf.json');
if (fs.existsSync(mcFile)) psfs.push(['Monte Carlo PSF', JSON.parse(fs.readFileSync(mcFile, 'utf8'))]);
const plain = (o) => (ArrayBuffer.isView(o) ? Array.from(o) : o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)])) : o);

for (const [name, psf] of psfs) {
  section(`${name}: heavy pattern, contour fit`);
  const reqs = [];
  await fractureCorrectAsync({ library, psf }, {}, null, async (req) => {
    if (req.kind === 'solve' || req.kind === 'fracture') return null;
    const t0 = performance.now(); const local0 = req.local(); const tJs = performance.now() - t0; const local = req.kind === 'sr' ? toCSR(local0) : local0;
    const payload = createEngine({ library: req.library, psf: req.psf }).srPayload(req.pts, req.kind, (s) => s.fi, req.roi);
    if (!payload) { reqs.push({ kind: req.kind, declined: true }); return local; }
    const inF = path.join(TMP, `gd4-${req.kind}.json`), outF = path.join(TMP, `gd4-${req.kind}-out.json`);
    fs.writeFileSync(inF, JSON.stringify(plain(payload)));
    execFileSync(EXE, [inF, outF]);
    const nat = JSON.parse(fs.readFileSync(outF, 'utf8'));
    let worst = 0, scale = 0, mismatch = 0;
    if (req.kind === 'targets') {
      for (const v of local) scale = Math.max(scale, Math.abs(v));
      for (let k = 0; k < local.length; k++) worst = Math.max(worst, Math.abs(local[k] - nat.values[k]));
    } else {
      for (const v of local.val) scale = Math.max(scale, Math.abs(v));
      const N = req.pts.length;
      for (let k = 0; k < N; k++) {
        const a = new Map(); for (let q = local.ptr[k]; q < local.ptr[k + 1]; q++) a.set(local.idx[q], local.val[q]);
        const b = new Map(); for (let q = nat.ptr[k]; q < nat.ptr[k + 1]; q++) b.set(nat.idx[q], nat.val[q]);
        for (const [key, v] of a) { if (!b.has(key)) { if (Math.abs(v) > 1e-12 * scale) mismatch++; worst = Math.max(worst, Math.abs(v)); } else worst = Math.max(worst, Math.abs(v - b.get(key))); }
        for (const [key, v] of b) if (!a.has(key)) { if (Math.abs(v) > 1e-12 * scale) mismatch++; worst = Math.max(worst, Math.abs(v)); }
      }
    }
    reqs.push({ kind: req.kind, points: req.pts.length, rel: worst / scale, mismatch, tJs, tNat: nat.ms, threads: nat.threads });
    return local;
  });
  for (const r of reqs) {
    if (r.declined) { check(`${r.kind}: the native core declines this kernel (helpers take it)`, true); continue; }
    check(`${r.kind}: native = JavaScript (worst ${r.rel.toExponential(1)} of the largest value, limit 1e-9)`, r.rel < 1e-9 && r.mismatch === 0, `${r.points.toLocaleString()} points${r.mismatch ? `, ${r.mismatch} keys only on one side` : ''}`);
    console.log(`     time: JavaScript one thread ${(r.tJs / 1000).toFixed(2)} s, native ${r.threads} threads ${(r.tNat / 1000).toFixed(2)} s → ${(r.tJs / r.tNat).toFixed(1)}×`);
  }
}
process.exitCode = summary('GD4 SR parity') ? 1 : 0;
