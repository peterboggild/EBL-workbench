// Gate G10C — development: the contrast curve's calibration and the "will it print" verdict.
//
// A contrast curve holds for one development (developer, time, temperature). Fab Studio's develop
// step must say so when it leaves those conditions — and say nothing when it does not; older recipes
// (whose spin step only had a "dev. time") take that time as the calibration. The verdict along a
// probe reads the resist off the curve point by point: a high-contrast resist prints a dense grating
// with full ridges, a low-contrast one thins them; scum shows near D₁₀₀; a negative resist stands at
// full height; dark erosion only where nothing developed.

import { check, section, summary } from './lib.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { RESIST_PRESETS, MAT_COLOR, M } from '../src/core/fab/materials.js';
import { calibrationOf, devDeviation } from '../src/core/physics/devcal.js';
import { developedProfile, judge, resistModel, clearingDose } from '../src/core/analysis/develop.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { makeLibrary, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { probeProfiles, doseForWidth } from '../src/core/analysis/cd.js';

section('Silicon is drawn light and shiny');
const si = MAT_COLOR[M.SI], lum = 0.2126 * si[0] + 0.7152 * si[1] + 0.0722 * si[2];
check('Si is a light grey (luminance > 160), a little blue, and distinct from Cr', lum > 160 && si[2] >= si[0] && Math.hypot(...si.map((v, i) => v - MAT_COLOR[M.CR][i])) > 40, `rgb(${si.join(', ')}), luminance ${lum.toFixed(0)}`);

section('Every preset says which development its curve is for');
check('each resist preset has a calibration: developer, time, temperature', Object.values(RESIST_PRESETS).every((p) => p.cal && p.cal.developer && p.cal.timeS > 0 && Number.isFinite(p.cal.tempC) && p.developers.includes(p.cal.developer)));
const cal = calibrationOf({}, RESIST_PRESETS.PMMA);
check('inside the calibration: no warning (time within 5 %, temperature within 1 °C)', !devDeviation(cal, { developer: 'MIBK_IPA', timeS: 62, tempC: 21.5 }).outside);
const d90 = devDeviation(cal, { developer: 'MIBK_IPA', timeS: 90, tempC: 21 });
check('90 s instead of 60 s: outside, said in words', d90.outside && /90 s instead of 60 s/.test(d90.text) && /uncertain/.test(d90.text), d90.text.slice(0, 90));
check('a warmer developer and another developer are both caught', devDeviation(cal, { developer: 'MIBK_IPA', timeS: 60, tempC: 25 }).outside && devDeviation(cal, { developer: 'IPA', timeS: 60, tempC: 21 }).outside);
check('an old recipe\'s "dev. time" is its calibration time', calibrationOf({ devTime: 45 }, RESIST_PRESETS.PMMA).timeS === 45);

section('Fab Studio: the develop step');
const SUB = { si: 200, ox: 50, poly: 0, met: 0, nmLat: 20, nmVert: 2, w: 600, d: 100, wfW: 900, wfD: 400 };
const spin = (extra = {}) => ({ thickness: 120, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 2, sidewall: 90, scum: 2, clearFrac: 0.5, devTime: 60, ...extra });
const develop = (extra = {}) => ({ targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 2, clearFrac: 0.5, D100: 450, scum: 2, ...extra });
const runDev = (spinX, devX) => {
  const eng = createFabEngine(); eng.buildSubstrate(SUB);
  eng.run('spinresist', spin(spinX));
  eng.run('expose', { pattern: 'grating', dose: 600, pitch: 200, duty: 50, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0 });
  return eng.run('develop', develop(devX));
};
const asCal = runDev({}, {});
check('developed as calibrated: no flag, no warning', asCal.ok && !asCal.uncertain && !/⚠/.test(asCal.msg), asCal.msg.slice(0, 80));
const longer = runDev({}, { devTime: 120 });
check('120 s instead of 60 s: still runs, flagged uncertain, with the reason', longer.ok && longer.uncertain && /⚠ Outside the contrast curve's calibration/.test(longer.msg) && /120 s instead of 60 s/.test(longer.msg));
const warm = runDev({ calTempC: 21 }, { tempC: 30 });
check('30 °C instead of 21 °C: flagged', warm.uncertain && /30 °C instead of 21 °C/.test(warm.msg));
const ownCurve = runDev({ calDeveloper: 'MIBK_IPA', calTimeS: 90, calTempC: 21, devTime: 90 }, { devTime: 90 });
check('a curve measured for 90 s, developed for 90 s: as calibrated', ownCurve.ok && !ownCurve.uncertain);

section('Will it print: the developed resist along a probe');
const PSF = { mode: 'manual', model: 'double', alpha: 8, beta: 31200, eta: 0.7 };
const line = (x) => makeRect(x, 0, 25, 50000, 100);
const L = makeLibrary('T'); L.cells.LINE = { name: 'LINE', shapes: [line(0)], refs: [] };
L.cells[L.top].refs.push(makeRef('LINE', { x: -50000, cols: 1001, colStep: [100, 0] }));
L.cells[L.top].shapes.push(line(-150000));
const E = createEngine({ library: L, psf: PSF }), q = async (pts, scs) => { const o = {}; for (const sc of scs) o[sc.key] = E.doseAt(pts, sc.field); return o; };
const dense = await probeProfiles({ a: [-425, 0], b: [425, 0] }, [{ key: 'd', field: 'delivered' }], q);
const iso = await probeProfiles({ a: [-150425, 0], b: [-149575, 0] }, [{ key: 'd', field: 'delivered' }], q);
const pmma = { D100: 450, gamma: 7, round: 0, tone: 'positive', thicknessNm: 100, scumNm: 0 };   // an ideal (unrounded) curve: clears at D₁₀₀
const v = (R, resist, B, extra = {}) => judge({ s: R.s, prof: R.profiles.d, ref: R.ref, others: R.others, target: 50, tol: 0.1, B, resist, ...extra });
const hi = v(dense, pmma, 918);
check('PMMA (γ 7), dense grating at its dose to size: prints, ridges at full height', hi.level === 'ok' && hi.ridgeNm > 95, `${hi.level}: ridge ${hi.ridgeNm.toFixed(1)} nm — ${hi.reasons.join('; ')}`);
const lo = v(dense, { ...pmma, gamma: 1.5, round: 0 }, 918);
check('the same with γ 1.5 (unrounded): the bottom width is the same, but the ridges between openings thin — not "prints"', Math.abs(lo.width - hi.width) < 0.5 && lo.ridgeNm < 0.6 * 100 && lo.level !== 'ok', `width ${lo.width.toFixed(2)} = ${hi.width.toFixed(2)} nm; ridge ${lo.ridgeNm.toFixed(0)} nm: ${lo.level} — ${lo.reasons[0]}`);
// the middle of the opening just above D₁₀₀ (an opening that barely clears): the scum tail is still there;
// at the dose to size the middle gets about twice D₁₀₀ and only ~0.3 nm of 2 nm survives
const pMid = iso.profiles.d[iso.s.findIndex((x) => x >= iso.ref)], Bscum = 1.05 * 450 / pMid;
const sc = v(iso, { ...pmma, scumNm: 2 }, Bscum);
check('an opening that barely clears keeps the preset\'s scum: descum', sc.level !== 'ok' && sc.residueNm > 0.5 && /scum/.test(sc.reasons.join(' ')), `${sc.residueNm.toFixed(2)} nm left at ${Bscum.toFixed(0)} µC/cm²`);
const under = v(iso, pmma, 600);
check('under-exposed: does not print, and says why', under.level === 'fail' && /does not clear/.test(under.reasons[0]));
const unc = v(iso, pmma, 1528, { outsideCalibration: true });
check('a development outside the calibration turns "prints" into "with remarks"', unc.level === 'warn' && /calibration/.test(unc.reasons.join(' ')));
const neg = v(iso, { D100: 300, gamma: 10, round: 0, tone: 'negative', thicknessNm: 100, scumNm: 0 }, 1100);
check('a negative resist (MEDUSA-like): the line stands at full height with clean spaces', neg.level === 'ok' && neg.ridgeNm > 99 && neg.residueNm < 0.5, `${neg.level}: height ${neg.ridgeNm.toFixed(1)} nm, residue ${neg.residueNm.toFixed(2)} nm`);
// a rounded curve is not done at D₁₀₀: widths are read where it is (as Fab Studio develops)
const rounded = { ...pmma, round: 1 }, Dc = clearingDose(resistModel(rounded));
const toSizeIdeal = doseForWidth(iso.s, iso.profiles.d, 450, 50, iso.ref, { others: iso.others }).dose;
const toSizeRound = doseForWidth(iso.s, iso.profiles.d, Dc, 50, iso.ref, { others: iso.others }).dose;
check('100 % rounding: fully cleared only at ≈ 1.27 × D₁₀₀, and the dose to size rises with it', Math.abs(Dc / 450 - 1.271) < 0.01 && Math.abs(toSizeRound / toSizeIdeal - Dc / 450) < 1e-3 && v(iso, rounded, toSizeRound).level === 'ok', `full clear ${Dc.toFixed(1)} µC/cm²; to size ${toSizeIdeal.toFixed(0)} → ${toSizeRound.toFixed(0)}`);
const R = resistModel(pmma), rem = developedProfile(iso.profiles.d, 1528, R, 2);
const far = rem[0], mid = rem[iso.s.findIndex((x) => x >= iso.ref)];
check('dark erosion only where nothing developed (Fab Studio\'s rule)', Math.abs(far - 98) < 1e-6 && mid < 0.5, `unexposed ${far.toFixed(2)} nm, opening ${mid.toFixed(2)} nm`);
{ // a probe that ends inside the opening is not called a merge: it may just be too short
  const xs = Array.from({ length: 101 }, (_, i) => -50 + i), prof = xs.map(() => 1);     // cleared all along
  const v = judge({ s: xs, prof, ref: 0, others: [], target: 40, tol: 0.1, B: 1000, resist: { D100: 100, gamma: 5, round: 0, tone: 'positive', thicknessNm: 100 } });
  check('an opening that runs off the probe: "reaches the end of the probe … or the probe is too short"', v.level === 'fail' && v.reasons.some((r) => /end of the probe/.test(r) && /too short/.test(r)) && !v.reasons.some((r) => /^the opening merges/.test(r)), v.reasons.join('; '));
}

process.exitCode = summary('G10C development') ? 1 : 0;
