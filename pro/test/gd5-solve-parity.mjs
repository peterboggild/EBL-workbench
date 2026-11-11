// DSW gate D5: the native solve (pectest.exe = the plugin's pec.cpp) against the page's JavaScript
// (solveFractured), on the exact problem a correction of the heavy course pattern hands it: the same
// short-range rows, the same long-range operator and spectrum, the same targets. Contour fit, control-
// point fit and long-range-only, default PSF; contour fit with the Monte Carlo PSF if present.
//   node test/gd5-solve-parity.mjs      (needs %TEMP%\ebw-dsw-stage\pectest.exe from the bundle's build.ps1)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
import { toCSR } from '../src/core/exposure/srrows.js';

const TMP = process.env.TEMP || '.';
const EXE = path.join(TMP, 'ebw-dsw-stage', 'pectest.exe');
if (!fs.existsSync(EXE)) { console.log(`GD5 solve parity: SKIPPED — ${EXE} not built (run the bundle's test/build.ps1)`); process.exit(0); }
const library = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const cases = [['default PSF, contour fit', demoProject().psf, {}], ['default PSF, control points', demoProject().psf, { fit: 'control' }], ['default PSF, long range only', demoProject().psf, { range: 'long' }]];
const mcFile = path.join(TMP, 'ebw-mcpsf.json');
if (fs.existsSync(mcFile)) cases.push(['Monte Carlo PSF, contour fit', JSON.parse(fs.readFileSync(mcFile, 'utf8')), {}]);
const plain = (o) => (ArrayBuffer.isView(o) ? Array.from(o) : o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)])) : o);
const relMax = (a, b) => { let w = 0, s = 0; for (let i = 0; i < a.length; i++) { w = Math.max(w, Math.abs(a[i] - b[i])); s = Math.max(s, Math.abs(a[i])); } return s ? w / s : w; };

for (const [name, psf, opts] of cases) {
  section(name);
  let done = false;
  await fractureCorrectAsync({ library, psf }, opts, null, async (req) => {
    if (req.kind !== 'solve') return null;
    const SR = toCSR(req.sr), nP = req.pts.length, nnz = SR.ptr[nP];
    const t0 = performance.now(); const js = req.local(); const tJs = performance.now() - t0;
    const inF = path.join(TMP, 'gd5-req.json'), rowsF = path.join(TMP, 'gd5-rows.bin'), outF = path.join(TMP, 'gd5-out.json');
    fs.writeFileSync(inF, JSON.stringify(plain({ prob: req.prob, pts: req.pts.xy || req.pts.flat(), lr: req.lr })));
    const head = Buffer.alloc(8); head.writeInt32LE(nP, 0); head.writeInt32LE(nnz, 4);
    fs.writeFileSync(rowsF, Buffer.concat([head, Buffer.from(SR.ptr.buffer, SR.ptr.byteOffset, 4 * (nP + 1)), Buffer.from(SR.idx.buffer, SR.idx.byteOffset, 4 * nnz), Buffer.from(SR.val.buffer, SR.val.byteOffset, 8 * nnz)]));
    execFileSync(EXE, [inF, rowsF, outF]);
    const nat = JSON.parse(fs.readFileSync(outF, 'utf8'));
    let flips = 0; for (let i = 0; i < js.cls.length; i++) if (js.cls[i] !== nat.cls[i]) flips++;
    check(`same iteration count (${js.it}) and error history`, nat.it === js.it && relMax(js.history, nat.history) < 1e-9, `native ${nat.it}, history differs by ${relMax(js.history, nat.history).toExponential(1)}`);
    check('same dose classes for every fragment', flips === 0 && relMax(js.classes, nat.classes) < 1e-12, `${flips} of ${js.cls.length} differ`);
    check('writing doses equal (limit 1e-12 of the largest)', relMax(js.write, nat.write) < 1e-12, relMax(js.write, nat.write).toExponential(1));
    check('delivered dose with the classes equal (limit 1e-9 of the largest)', relMax(js.gotQ, nat.gotQ) < 1e-9, `${relMax(js.gotQ, nat.gotQ).toExponential(1)} over ${nP.toLocaleString()} points`);
    console.log(`     ${req.prob.nF.toLocaleString()} fragments, ${nP.toLocaleString()} points, ${nnz.toLocaleString()} short-range entries, ${req.lr ? req.lr.K.length.toLocaleString() + ' long-range' : 'no long-range'} entries`);
    console.log(`     time: JavaScript one thread ${(tJs / 1000).toFixed(2)} s, native ${nat.threads} threads ${(nat.ms / 1000).toFixed(2)} s → ${(tJs / nat.ms).toFixed(1)}×`);
    done = true;
    return js;
  });
  check('the correction handed its solve over', done);
}
process.exitCode = summary('GD5 solve parity') ? 1 : 0;
