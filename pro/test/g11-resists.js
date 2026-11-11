// Gate G11 — the resist library: data, model, regimes, packs.
//
// Every built-in resist (the e-beam resists in DTU Nanolab's cleanroom) has a process window, an
// analytical best guess and its sources. The model reproduces DTU's own CSAR measurements (thickness,
// development time, voltage) from one anchor; it moves a curve the right way for each variable — and
// the opposite way for negative resists where the physics says so; it says, every time, whether a
// number is calibrated, inside the process window, extrapolated or unsupported, and widens its
// uncertainty with the distance travelled. Packs only add; a correction supersedes.

import { check, section, summary } from './lib.js';
import { BUILTIN_RESISTS, DEV_NAMES } from '../src/core/resists/builtin.js';
import { predict, fitCurve, mergeLibrary, makePack, validatePack, validateDataset, matches, grunRangeUm, MODEL_DOC } from '../src/core/resists/model.js';
import { makeResist, remainingFraction } from '../src/core/physics/resist.js';
import { RESIST_PRESETS, RESIST_MAT_MAP, MAT_COLOR, MAT_NAMES, DEVELOPERS, isResistUnexp, isResistExp, LIBRARY_PRESETS } from '../src/core/fab/materials.js';
import { createFabEngine } from '../src/core/fab/engine.js';
import { developConditions } from '../src/core/resists/move.js';

const byId = Object.fromEntries(BUILTIN_RESISTS.map((r) => [r.id, r]));
const ratio = (a, b) => a / b;

section('The library: the resists in the cleanroom, each complete');
check('nine resists: CSAR, ZEP, PMMA, PMMA 50K, AR-P 617 (positive); HSQ, mr-EBL, AR-N 7520, Medusa 82 (negative)', ['CSAR', 'ZEP', 'PMMA', 'PMMA50K', 'ARP617'].every((k) => byId[k]?.tone === 'positive') && ['HSQ', 'MREBL', 'ARN7520', 'MEDUSA'].every((k) => byId[k]?.tone === 'negative'), BUILTIN_RESISTS.map((r) => r.id).join(', '));
for (const r of BUILTIN_RESISTS) {
  const M = r.model, W = r.window;
  const ok = M.ref.D100 > 0 && M.ref.gamma > 0 && M.refBasis && M.refUncertainty > 0 && W.kV && W.thicknessNm && W.timeS && W.tempC && W.developers?.length
    && ['nE', 'p', 'q', 'EDeV', 'cGamma'].every((k) => Number.isFinite(M[k]?.value) && Number.isFinite(M[k]?.sd));
  check(`${r.id}: reference, process window and every law with its spread`, ok);
  const cited = new Set([...(M.refSources || []), ...r.datasets.flatMap((d) => d.provenance?.sources || []), ...r.advice.flatMap((a) => a.sources || [])]);
  const missing = [...cited].filter((id) => !r.sources[id]);
  check(`${r.id}: every source cited is listed (with a link where one exists)`, !missing.length && Object.values(r.sources).every((s) => s.cite), missing.join(', '));
  check(`${r.id}: every dataset passes validation and has its conditions`, r.datasets.every((d) => !validateDataset(d).length), r.datasets.flatMap((d) => validateDataset(d).map((e) => `${d.id}: ${e}`)).join('; '));
  check(`${r.id}: every developer has a name`, [...new Set([...W.developers, ...Object.keys(M.developers || {}), ...r.datasets.map((d) => d.conditions.developer)])].every((d) => DEV_NAMES[d]));
  check(`${r.id}: the reference conditions lie inside the process window`, predict({ ...r, datasets: [] }, M.ref).regime === 'window');
}
check('CSAR and AR-N 7520 are anchored on DTU measurements; the others are marked best guesses', /measured at DTU/.test(byId.CSAR.model.refBasis) && /measured at DTU/.test(byId.ARN7520.model.refBasis) && ['ZEP', 'PMMA', 'HSQ', 'MREBL'].every((k) => !/measured at DTU/.test(byId[k].model.refBasis)));
check('curves given only as onset / D50 / clearing doses are marked rebuilt', BUILTIN_RESISTS.every((r) => r.datasets.every((d) => d.rebuilt === !!d.summary)));

section('CSAR: DTU\'s own measurements from one anchor (100 kV, 188 nm, 60 s)');
const csar = byId.CSAR, only = (ids) => ({ ...csar, datasets: csar.datasets.filter((d) => ids.includes(d.id)) });
const anchorOnly = only(['dtu-100kV-188nm']);
const at = (r, c) => predict(r, { kV: 100, thicknessNm: 188, developer: 'AR600_546', timeS: 60, tempC: 21, ...c });
const dsD = (id) => csar.datasets.find((d) => d.id === id).fit.D100;
for (const [id, c] of [['dtu-100kV-70nm', { thicknessNm: 70 }], ['dtu-100kV-900nm-30s', { thicknessNm: 900, timeS: 30 }], ['dtu-100kV-900nm-60s', { thicknessNm: 900 }], ['dtu-100kV-900nm-90s', { thicknessNm: 900, timeS: 90 }], ['dtu-eline-30kV', { kV: 30, thicknessNm: 180 }], ['dtu-eline-20kV', { kV: 20, thicknessNm: 180 }]]) {
  const P = at(anchorOnly, c), r = ratio(P.D100, dsD(id));
  check(`${id}: predicted within 25 % and within 1.5 σ`, Math.abs(r - 1) < 0.25 && Math.abs(Math.log(r)) < 1.5 * P.sigmaLn + 0.05, `${P.D100.toFixed(0)} vs ${dsD(id).toFixed(0)} µC/cm² (±${(100 * (Math.exp(P.sigmaLn) - 1)).toFixed(0)} %, ${P.regime})`);
}

section('The laws move the curve the right way');
const dir = (r, c0, c1) => predict({ ...r, datasets: [] }, { ...r.model.ref, ...c1 }).D100 / predict({ ...r, datasets: [] }, { ...r.model.ref, ...c0 }).D100;
for (const id of ['CSAR', 'ZEP', 'PMMA']) {
  check(`${id}: higher kV needs more dose`, dir(byId[id], { kV: 50 }, { kV: 100 }) > 1.6);
  check(`${id}: longer development needs less dose`, dir(byId[id], { timeS: 60 }, { timeS: 120 }) < 1);
  check(`${id}: colder development needs more dose, and sharpens the curve`, dir(byId[id], {}, { tempC: byId[id].model.ref.tempC - 10 }) > 1.2 && predict({ ...byId[id], datasets: [] }, { ...byId[id].model.ref, tempC: byId[id].model.ref.tempC - 10 }).gamma > byId[id].model.ref.gamma);
  check(`${id}: a thicker film needs more dose`, dir(byId[id], {}, { thicknessNm: byId[id].model.ref.thicknessNm * 1.5 }) > 1);
}
const hsq = byId.HSQ;
check('HSQ: hotter development needs MORE dose and sharpens (negative resist)', dir(hsq, {}, { tempC: 25 }) > 1 && predict({ ...hsq, datasets: [] }, { ...hsq.model.ref, tempC: 25 }).gamma > hsq.model.ref.gamma);
check('HSQ: development in plain TMAH is self-limiting (time barely matters)', Math.abs(dir(hsq, {}, { timeS: 120 }) - 1) < 0.02);
check('HSQ: salty development gives a much steeper curve', predict({ ...hsq, datasets: [] }, { ...hsq.model.ref, developer: 'SALTY' }).gamma > 3 * hsq.model.ref.gamma);
check('HSQ: AZ 400K needs 3–5× the TMAH dose (DTU process flow)', (() => { const r = dir(hsq, {}, { developer: 'AZ400K' }); return r >= 3 && r <= 5; })());
check('ZEP: the Georgia Tech temperature series within 25 % from its RT point', (() => {
  const z = byId.ZEP, rt = { ...z, datasets: z.datasets.filter((d) => d.id === 'gt-100kV-30s-RT') };
  return [['gt-100kV-30s-10C', 10], ['gt-100kV-30s-0C', 0], ['gt-100kV-30s-30C', 30]].every(([id, T]) => Math.abs(predict(rt, { kV: 100, thicknessNm: 60, developer: 'ZEDN50', timeS: 30, tempC: T }).D100 / z.datasets.find((d) => d.id === id).fit.D100 - 1) < 0.25);
})());
check('PMMA: Cord\'s cold-development series (30 kV) from its 15 °C point within 20 %', (() => {
  const p = byId.PMMA, one = { ...p, datasets: p.datasets.filter((d) => d.id === 'cord-30kV-15C') };
  return [['cord-30kV-0C', 0], ['cord-30kV-m15C', -15]].every(([id, T]) => Math.abs(predict(one, { kV: 30, thicknessNm: 160, developer: 'MIBK_IPA', timeS: 60, tempC: T }).D100 / p.datasets.find((d) => d.id === id).fit.D100 - 1) < 0.2);
})());
check('below the saturation temperature development no longer slows', (() => { const P1 = at(anchorOnly, { tempC: -20 }), P2 = at(anchorOnly, { tempC: -40 }); return Math.abs(P1.D100 / P2.D100 - 1) < 1e-9 && P2.notes.some((n) => /saturation/.test(n)); })());

section('Regimes: always said, uncertainty grows with distance');
const P0 = at(csar, {});
check('at DTU\'s measured conditions: calibrated, from DTU\'s curve (not a literature one that also matches)', P0.regime === 'measured' && /dtu-100kV-188nm/.test(P0.basis) && P0.notes.some((n) => /disagree/.test(n)), P0.basis);
const Pw = at(csar, { kV: 50, thicknessNm: 120 });
check('50 kV, 120 nm: inside the process window, no excursions', Pw.regime === 'window' && !Pw.excursions.length);
const Pt = at(csar, { tempC: 5 }), Pk = at(csar, { kV: 5, thicknessNm: 188 });
check('5 °C: extrapolated, the excursion named', Pt.regime === 'extrapolated' && Pt.excursions.some((e) => /5 °C/.test(e)));
check('5 kV: extrapolated — outside the window and thicker than a tenth of the electron range', Pk.regime === 'extrapolated' && Pk.excursions.some((e) => /kV/.test(e)) && Pk.excursions.some((e) => /electron range/.test(e)));
check('the further from the anchor, the wider the uncertainty', at(anchorOnly, { timeS: 30 }).sigmaLn < at(anchorOnly, { timeS: 10 }).sigmaLn && at(anchorOnly, { kV: 50 }).sigmaLn < at(anchorOnly, { kV: 20 }).sigmaLn);
const Pu = at(csar, { developer: 'WATER' });
check('an unknown developer: unsupported, very wide', Pu.regime === 'unsupported' && Pu.sigmaLn >= 0.7);
check('a best-guess resist is never more certain than ±30 % without a curve', ['PMMA', 'HSQ', 'MREBL'].every((k) => predict({ ...byId[k], datasets: [] }, byId[k].model.ref).sigmaLn >= 0.3));
check('Everhart–Hoff range: ≈ 2 µm at 10 kV, ≈ 100 µm at 100 kV in a polymer', grunRangeUm(100, 1.2) > 90 && grunRangeUm(100, 1.2) < 120 && grunRangeUm(10, 1.2) > 1.5 && grunRangeUm(10, 1.2) < 2.2);

section('The model can be inspected: the steps shown reproduce the number');
for (const [r, c] of [[csar, { kV: 50, thicknessNm: 120, developer: 'AR600_548', timeS: 90, tempC: 10 }], [byId.HSQ, { kV: 30, thicknessNm: 60, developer: 'SALTY', timeS: 240, tempC: 24 }], [byId.PMMA, { kV: 20, thicknessNm: 300, developer: 'IPA_H2O', timeS: 30, tempC: -25 }]]) {
  const P = predict(r, c), prod = P.steps.reduce((a, s) => a * (s.what === 'anchor' ? s.D100 : s.factor ?? 1), 1), sig = Math.sqrt(P.steps.reduce((a, s) => a + (s.sigma ?? 0) ** 2, 0));
  check(`${r.id} ${c.developer}: anchor × the factors shown = D₁₀₀, and √Σσ² = σ`, Math.abs(prod / P.D100 - 1) < 1e-9 && Math.abs(sig - P.sigmaLn) < 1e-9 && P.steps.every((s) => s.text), `${P.steps.length} steps, ${P.D100.toFixed(1)} µC/cm²`);
}
check('the documentation of the model names every law and the regimes', (() => { const t = JSON.stringify(MODEL_DOC); return ['nE', 'p', 'q', 'E_D', 'T_sat', 'cγ', 'CALIBRATED', 'INSIDE THE PROCESS WINDOW', 'EXTRAPOLATED', 'UNSUPPORTED', 'Everhart', '±5 %', '±15 %'].every((w) => t.includes(w)); })());

section('Test structures: a clearing dose is the large-area value only on pads ≫ β');
check('every curve records its test structure; nothing is claimed that the source does not state', BUILTIN_RESISTS.every((r) => r.datasets.every((d) => ['pads', 'lines', 'unknown'].includes(d.structure?.kind) && d.structure.text)) && BUILTIN_RESISTS.every((r) => r.datasets.every((d) => d.structure.kind !== 'pads' || (r.id === 'MEDUSA' && /^dtu-100kV/.test(d.id) && /150 µm × 300 µm/.test(d.structure.text)))));
check('DTU\'s CSAR curves were measured on 100 nm lines (LabAdviser): marked, and the anchor note says so', byId.CSAR.datasets.filter((d) => /^dtu-100kV/.test(d.id)).every((d) => d.structure.kind === 'lines') && at(csar, {}).notes.some((n) => /100 nm lines/.test(n) && /not on pads ≫ β/.test(n)));
check('a line-based anchor adds σ 0.2 (up to ×1.5 too high, by an unknown amount), shown as its own step', at(anchorOnly, {}).steps.some((s) => s.what === 'test structure' && s.sigma === 0.2));
const padsOK = predict({ ...csar, datasets: [{ ...csar.datasets[0], id: 'pads', structure: { kind: 'pads', sizeUm: 200, text: '200 µm pads' } }] }, csar.datasets[0].conditions);
check('200 µm pads at 100 kV (≥ 3β): no structure note, no extra σ', !padsOK.notes.some((n) => /test structure|pads ≫ β/.test(n)) && !padsOK.steps.some((s) => s.what === 'test structure'));
check('an unstated structure is said to be unknown, without changing σ', predict(byId.ARN7520, byId.ARN7520.model.ref).notes.some((n) => /not stated/.test(n)));

section('Medusa 82 (AR-N 8200): the post-exposure bake as a sixth condition');
const med = byId.MEDUSA, m170 = { ...med, datasets: med.datasets.filter((d) => d.id === 'dtu-100kV-peb170') };
const atP = (r, peb) => predict(r, { kV: 100, thicknessNm: 110, developer: 'AR300_47_11', timeS: 60, tempC: 21, ...(peb != null ? { pebC: peb } : {}) });
for (const t of [160, 150, 130]) { const P = atP(m170, t), D = med.datasets.find((d) => d.id === `dtu-100kV-peb${t}`).fit.D100; check(`from the 170 °C curve alone, the PEB law gives DTU's ${t} °C curve within 25 %`, Math.abs(P.D100 / D - 1) < 0.25, `${P.D100.toFixed(0)} vs ${D.toFixed(0)} µC/cm²`); }
check('a curve matches only at its own PEB (±2 °C): 170 is calibrated, 140 is inside the window', atP(med, 170).regime === 'measured' && atP(med, 140).regime === 'window' && atP(med, 172).regime === 'measured');
check('a PEB outside 130–180 °C is EXTRAPOLATED, named', atP(med, 200).regime === 'extrapolated' && atP(med, 200).excursions.some((e) => /PEB 200 °C/.test(e)));
check('no PEB given: the reference’s is assumed, and said', atP(med, null).notes.some((n) => /post-exposure bake not given/.test(n)));
check('the PEB step appears in "how this number was made"', atP(m170, 150).steps.some((s) => s.what === 'pebC' && /PEB|exp/.test(s.text)));
check('DTU’s Medusa curves were measured on 150 × 300 µm rectangles (pads ≫ β): no structure note', !atP(med, 170).notes.some((n) => /test structure|pads ≫ β/.test(n)));
check('Fab Studio: Medusa developed after a 150 °C PEB instead of the curve’s 170 °C — moved to more dose, named', (() => { const dc = developConditions({ lib: 'MEDUSA', D100: 213, contrast: 15, resistThick: 110, calThicknessNm: 110, calKV: 100, calDeveloper: 'AR300_47_11', calTimeS: 60, calTempC: 21, extras: { pebC: 150 }, calExtras: { pebC: 170 } }, LIBRARY_PRESETS.MEDUSA, { developer: 'AR300_47_11', timeS: 60, tempC: 21 }, 100); return dc.other.some((o) => /PEB 150 °C instead of 170 °C/.test(o)) && dc.move.factor > 1.8; })());

section('PMMA 50K (low molecular weight): the bottom of a double layer');
{
  const pure = (id) => ({ ...byId[id], datasets: [] }), at50 = (T) => predict(pure('PMMA50K'), { ...byId.PMMA.model.ref, tempC: T }).D100 / predict(pure('PMMA'), { ...byId.PMMA.model.ref, tempC: T }).D100;
  check('about 0.75 × 950K at room temperature (literature 0.7–0.85)', Math.abs(at50(21) - 0.75) < 0.02, at50(21).toFixed(2));
  check('developed cold, the advantage disappears (Yan 2008: all MW alike at −10 °C)', Math.abs(at50(-10) - 1) < 0.15, at50(-10).toFixed(2));
  check('no DTU data: marked a best guess, with its sources', /best guess/.test(byId.PMMA50K.model.refBasis) && byId.PMMA50K.model.refSources.every((k) => byId.PMMA50K.sources[k]));
  check('Learning and Advanced both have it, with its own material', RESIST_PRESETS.PMMA50K && !RESIST_PRESETS.PMMA50K.lib && LIBRARY_PRESETS.PMMA50K?.lib === 'PMMA50K' && RESIST_MAT_MAP.PMMA50K && MAT_NAMES[RESIST_MAT_MAP.PMMA50K] === 'PMMA 50K');
  // a bilayer in Fab Studio: 50K below, 950K on top; one exposure; each layer developed → the bottom opens wider
  const eng = createFabEngine(); eng.buildSubstrate({ si: 200, ox: 0, poly: 0, met: 0, nmLat: 5, nmVert: 2, w: 600, d: 100, wfW: 900, wfD: 400 });
  const spin = (name, th) => { const p = RESIST_PRESETS[name]; eng.run('spinresist', { thickness: th, type: 'positive', resist: name, dose: p.dose, contrast: p.contrast, soft: p.soft ?? 1, D100: p.D100, darkErosion: p.darkErosion, sidewall: 90, scum: 0.01, clearFrac: 0.5, devTime: 60, calDeveloper: 'MIBK_IPA', calTimeS: 60, calTempC: 21 }); };
  spin('PMMA50K', 100); spin('PMMA', 80);
  // a graded dose across a 40 nm line, as the PSF delivers it (a Gaussian edge, σ 50 nm), 800 µC/cm² at the centre
  const Wc = eng.state.W, prof = new Float32Array(Wc).map((_, x) => { const u = Math.abs((x + 0.5) * eng.state.nmLat - 300); return 800 * (u < 20 ? 1 : Math.exp(-(((u - 20) / 50) ** 2))); });
  eng.run('expose', { source: 'layout', scale: 1, pattern: 'layout' }, { doseMaps: Array.from({ length: eng.state.D }, () => prof) });
  const d1 = eng.run('develop', { targetResist: 'PMMA', developer: 'MIBK_IPA', devTime: 60, tempC: 21 }), d2 = eng.run('develop', { targetResist: 'PMMA50K', developer: 'MIBK_IPA', devTime: 60, tempC: 21 });
  const st = eng.state, g = st.grid[0], W = st.W, H = st.H;
  const widthOf = (mat) => { let n = 0; for (let x = 0; x < W; x++) { let hasRes = false, hadAny = false; for (let y = 0; y < H; y++) { const m = g[y * W + x]; if (m === mat) hasRes = true; } if (!hasRes) n++; } return n; };
  const top = W - [...Array(W).keys()].filter((x) => { for (let y = 0; y < H; y++) if (g[y * W + x] === RESIST_MAT_MAP.PMMA) return true; return false; }).length;
  const bot = W - [...Array(W).keys()].filter((x) => { for (let y = 0; y < H; y++) if (g[y * W + x] === RESIST_MAT_MAP.PMMA50K) return true; return false; }).length;
  check('Fab Studio bilayer (PMMA 50K under 950K): both develop; the bottom opens wider — an undercut', d1.ok && d2.ok && bot > top && top > 0, `top opening ${top * st.nmLat} nm, bottom ${bot * st.nmLat} nm`);
}

check('a best guess never shows as calibrated, even at its own conditions', ['PMMA', 'HSQ', 'MREBL', 'PMMA50K'].every((k) => predict(byId[k], byId[k].model.ref).regime === 'window'));

section('AR-P 617 copolymer: the softbake as its extra condition');
{
  const r = byId.ARP617, at617 = (bake) => predict({ ...r, datasets: r.datasets.filter((d) => d.id === 'dtu-100kV-bake200') }, { kV: 100, thicknessNm: 295, developer: 'AR600_50', timeS: 90, tempC: 21, bakeC: bake });
  for (const b of [180, 160]) { const D = r.datasets.find((d) => d.id === `dtu-100kV-bake${b}`).fit.D100; check(`from the 200 °C curve alone, the bake law gives DTU's ${b} °C curve within 25 %`, Math.abs(at617(b).D100 / D - 1) < 0.25, `${at617(b).D100.toFixed(0)} vs ${D.toFixed(0)} µC/cm²`); }
  check('a bake outside 160–200 °C is extrapolated, named; an unknown developer is unsupported', at617(220).regime === 'extrapolated' && at617(220).excursions.some((e) => /bake 220/.test(e)) && predict(r, { ...r.model.ref, developer: 'MIBK_IPA' }).regime === 'unsupported');
  check('a Fab material and a library preset of its own', RESIST_MAT_MAP.ARP617 && MAT_NAMES[RESIST_MAT_MAP.ARP617] === 'AR-P 617' && LIBRARY_PRESETS.ARP617?.lib === 'ARP617');
}

section('Fitting a measured curve');
for (const [tone, D100, gamma, round] of [['positive', 300, 4, 0.3], ['negative', 1200, 2, 0.1]]) {
  const R = makeResist({ D100, gamma, round, tone, thicknessNm: 100 });
  const pts = [0.2, 0.35, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.4, 2].map((k) => [k * D100, remainingFraction(R, k * D100)]);
  const f = fitCurve(pts, tone);
  check(`${tone}: a curve's own points give it back (D₁₀₀ within 3 %)`, Math.abs(f.D100 / D100 - 1) < 0.03 && f.rms < 0.01, `D100 ${f.D100.toFixed(1)}, γ ${f.gamma.toFixed(2)}, rms ${f.rms.toExponential(1)}`);
}
check('fewer than three points: refused', (() => { try { fitCurve([[1, 1], [2, 0]]); return false; } catch { return true; } })());

section('Packs: only add; corrections supersede');
const ds = (id, D100, extra = {}) => ({ id, quality: 'measured', conditions: { kV: 100, thicknessNm: 300, developer: 'AR600_546', timeS: 60, tempC: 21 }, fit: { D100, gamma: 4, round: 0.3 }, provenance: { who: 'a user', lab: 'DTU' }, ...extra });
const pack = makePack({ author: 'a user', resists: [{ id: 'CSAR', datasets: [ds('u1', 330)] }] });
check('a valid pack validates', !validatePack(pack).length);
check('a dataset without its conditions is refused', validateDataset({ ...ds('bad', 300), conditions: { kV: 100 } }).length >= 3);
check('a dataset without provenance is refused', validateDataset({ ...ds('bad', 300), provenance: {} }).length === 1);
check('not a pack: refused', validatePack({ resists: [] }).length === 1);
const lib = mergeLibrary(BUILTIN_RESISTS, [pack]);
const csar2 = lib.find((r) => r.id === 'CSAR');
check('the merged dataset is there, tagged with its author; the built-in library is untouched', csar2.datasets.some((d) => d.id === 'u1' && d.from === 'a user') && !byId.CSAR.datasets.some((d) => d.id === 'u1'));
check('a pack never replaces: the same id twice is kept once', mergeLibrary(BUILTIN_RESISTS, [pack, pack]).find((r) => r.id === 'CSAR').datasets.filter((d) => d.id === 'u1').length === 1);
const P300 = predict(csar2, { kV: 100, thicknessNm: 300, developer: 'AR600_546', timeS: 60, tempC: 21 });
check('your measured curve calibrates its conditions', P300.regime === 'measured' && /u1/.test(P300.basis) && Math.abs(P300.D100 - 330) < 1e-9);
const fix = makePack({ author: 'a user', resists: [{ id: 'CSAR', datasets: [ds('u2', 310, { supersedes: 'u1' })] }] });
const lib3 = mergeLibrary(BUILTIN_RESISTS, [pack, fix]), P3 = predict(lib3.find((r) => r.id === 'CSAR'), { kV: 100, thicknessNm: 300, developer: 'AR600_546', timeS: 60, tempC: 21 });
check('a correction supersedes the old curve (which stays, marked)', /u2/.test(P3.basis) && lib3.find((r) => r.id === 'CSAR').datasets.find((d) => d.id === 'u1').superseded === true);
const newResist = makePack({ author: 'x', resists: [{ id: 'NEWR', name: 'A new resist', tone: 'positive', model: { ref: { kV: 50, thicknessNm: 100, developer: 'X', timeS: 60, tempC: 21, D100: 100, gamma: 3 } }, datasets: [] }] });
check('a pack can add a whole new resist', mergeLibrary(BUILTIN_RESISTS, [newResist]).some((r) => r.id === 'NEWR'));
check('matching tolerances: 5 % in time, 1 °C, 15 % in thickness', matches(ds('m', 1), { kV: 100, thicknessNm: 340, developer: 'AR600_546', timeS: 62, tempC: 21.8 }) && !matches(ds('m', 1), { kV: 100, thicknessNm: 300, developer: 'AR600_546', timeS: 66, tempC: 21 }));

section('Fab Studio: the library\'s resists, and the develop step moves the curve');
check('ZEP, HSQ, mr-EBL and AR-N 7520 are Fab materials with their own colours and exposed states', ['ZEP', 'HSQ', 'MREBL', 'ARN7520'].every((k) => RESIST_MAT_MAP[k] && isResistUnexp(RESIST_MAT_MAP[k]) && isResistExp(RESIST_MAT_MAP[k] + 1) && MAT_COLOR[RESIST_MAT_MAP[k]] && MAT_NAMES[RESIST_MAT_MAP[k]]) && MAT_COLOR.length === MAT_NAMES.length);
check('their presets are the library\'s reference curves and developments', ['ZEP', 'HSQ', 'MREBL', 'ARN7520'].every((k) => { const p = RESIST_PRESETS[k], r = byId[k].model.ref; return p.lib === k && Math.abs(p.D100 / r.D100 - 1) < 0.01 && p.cal.developer === r.developer && p.type === byId[k].tone && DEVELOPERS[p.cal.developer]; }));
const SUB = { si: 200, ox: 50, poly: 0, met: 0, nmLat: 20, nmVert: 2, w: 600, d: 100, wfW: 900, wfD: 400 };
const fabDev = (id, dev, thick = RESIST_PRESETS[id].thicknessNm, kV = null) => {
  const p = RESIST_PRESETS[id], eng = createFabEngine(); eng.buildSubstrate(SUB);
  eng.run('spinresist', { thickness: thick, type: p.type, resist: id, dose: p.dose, contrast: p.contrast, soft: p.soft, D100: p.D100, darkErosion: p.darkErosion, sidewall: 90, scum: p.scum, clearFrac: 0.5, devTime: p.cal.timeS, calDeveloper: p.cal.developer, calTimeS: p.cal.timeS, calTempC: p.cal.tempC });
  eng.run('expose', { pattern: 'grating', dose: 2 * p.dose, pitch: 200, duty: 50, lineW: 100, dotPitch: 300, dotDiam: 80, dotSlice: 0 });
  return eng.run('develop', { targetResist: id, developer: dev.developer ?? p.cal.developer, devTime: dev.timeS ?? p.cal.timeS, tempC: dev.tempC ?? p.cal.tempC, ...(kV ? { kV } : {}) });
};
const zc = fabDev('ZEP', {}), zt = fabDev('ZEP', { timeS: 240 }), zx = fabDev('ZEP', { tempC: -10 });
check('ZEP as calibrated: no flag, the preset\'s curve', zc.ok && !zc.uncertain && !zc.modelled && Math.abs(zc.params.D100 / RESIST_PRESETS.ZEP.D100 - 1) < 1e-6);
check('ZEP developed twice as long (inside the window): curve moved to less dose, marked as modelled, not flagged', zt.ok && !zt.uncertain && /inside the process window/.test(zt.modelled || '') && zt.params.D100 < RESIST_PRESETS.ZEP.D100 * 0.95, `D100 ${zt.params.D100.toFixed(0)} (was ${RESIST_PRESETS.ZEP.D100})`);
check('ZEP at −10 °C (outside the window): moved to more dose, flagged EXTRAPOLATED', zx.ok && zx.uncertain && zx.regime === 'extrapolated' && /EXTRAPOLATED/.test(zx.msg) && zx.params.D100 > RESIST_PRESETS.ZEP.D100);
const zh = fabDev('ZEP', {}, 400), zk = fabDev('ZEP', {}, undefined, 50);
check('ZEP spun 2.5× thicker than its curve: moved to more dose (the curve holds for one film), and said so', zh.ok && zh.params.D100 > RESIST_PRESETS.ZEP.D100 * 1.1 && /400 nm film instead of 160 nm/.test(zh.msg), zh.msg.slice(0, 160));
check('ZEP exposed at 50 kV, its curve at 100 kV: moved to less dose', zk.ok && zk.params.D100 < RESIST_PRESETS.ZEP.D100 * 0.7 && /50 kV instead of 100 kV/.test(zk.msg));
const hh = fabDev('HSQ', { developer: 'TMAH25' });
check('HSQ in 25 % TMAH: a known developer — more dose, steeper', hh.ok && !hh.uncertain && hh.params.D100 > RESIST_PRESETS.HSQ.D100 && hh.params.contrast > RESIST_PRESETS.HSQ.contrast);
const pmmaOld = fabDev('PMMA', { timeS: 90 });
check('a studio preset without a library model keeps the old behaviour (flag only, curve unchanged)', pmmaOld.uncertain && !pmmaOld.modelled && pmmaOld.params.D100 === RESIST_PRESETS.PMMA.D100);

process.exit(summary('G11 resist library') ? 1 : 0);
