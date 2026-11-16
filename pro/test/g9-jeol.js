// Gate G9 — the JEOL module (machine-specific: JBX-9500FS at DTU Nanolab) and the BEAMER PSF import.
//
// Real files first (test/fixtures/jeol, from a DTU job of October 2026): ShapeMatrix_v2.gds with its
// jobdeck, schedule and JEOL's own write-time estimate (wrtest CSV), and a BEAMER .lpsf. The
// module must reproduce JEOL's shot count from the GDS, its calibration and stage times from the
// model, and its layer time once the doses are known; its MODULAT text must match the JDF's own
// layout, and its .jdf/.sdf must read back with the EBL Estimator v2's parsers (the reference
// implementation the time model came from, extracted in estimator-v2-core.js).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { check, section, summary, relErr, SRC_ROOT } from './lib.js';
import { importBeamerPsf, parseBeamerPsfXml, beamerPsfText, looksLikeBeamerPsf } from '../src/core/psf/beamer.js';
import { radialIntegral } from '../src/core/psf/psf.js';
import { tablePSF, psfLabel } from '../src/core/psf/settings.js';
import { readGds } from '../src/core/gds/read.js';
import { JBX9500_DTU as P } from '../plugins/jeol9500/profile.js';
import { patternStats, doseRanks, writeTime, currentSweep, jdfText, sdfText, checkPlan, parseWrtestCSV } from '../plugins/jeol9500/plan.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect, makePoly } from '../src/core/geom/shapes.js';

const FIX = path.join(SRC_ROOT, 'test', 'fixtures', 'jeol');
const rd = (f, enc) => readFileSync(path.join(FIX, f), enc);

// the estimator's own code, for parsing and figure-count parity
const E = vm.createContext({ console, Math, Map, Set, Uint8Array, Float32Array, Float64Array, Int32Array, Array, Object, JSON, Number, String, isFinite, parseInt, parseFloat, RegExp, Error, Infinity, NaN, decodeURIComponent, DataView, ArrayBuffer });
vm.runInContext(rd('estimator-v2-core.js', 'utf8').replace(/^const /gm, 'var ').replace(/^let /gm, 'var '), E);
const est = (k) => vm.runInContext(k, E);

// ------------------------------------------------------------------ BEAMER PSF
section('BEAMER PSF (.lpsf, zlib XML)');
const lpsf = rd('Si_SiO2_100nm_PMMA_200nm_100kV_z50nm.lpsf');
check('recognised as a BEAMER PSF', looksLikeBeamerPsf(new Uint8Array(lpsf)));
const { psf, xml } = await importBeamerPsf(new Uint8Array(lpsf), { name: 'Si_SiO2_100nm_PMMA_200nm_100kV_z50nm.lpsf' });
const m = psf.meta;
check('energy, depth, electrons, simulator', m.energyKeV === 100 && Math.abs(m.depthNm - 50) < 1e-9 && m.electrons === 1e6 && /mcTrace/.test(m.simulator), `${m.energyKeV} kV, ${m.depthNm} nm, ${m.electrons}, ${m.simulator}`);
check('stack PMMA 200 / SiO2 100 / Si 700 µm', JSON.stringify(m.stack) === JSON.stringify([{ material: 'PMMA', thicknessNm: 200 }, { material: 'SiO2', thicknessNm: 100 }, { material: 'Si', thicknessNm: 700000 }]));
check('246 points (the r = 0 point dropped), radii ascending in nm', psf.r.length === 246 && psf.r[0] === 1 && psf.r.every((r, i) => !i || r > psf.r[i - 1]), `${psf.r.length}, ${psf.r[0]} … ${psf.r[psf.r.length - 1].toFixed(0)} nm`);
const tot = radialIntegral(psf.r, psf.f);
check('normalised: ∫2πr f dr = 1', Math.abs(tot - 1) < 1e-9, tot.toFixed(9));
const raw = parseBeamerPsfXml(xml);
const k10 = raw.r.findIndex((r) => r >= 10), ratio = (psf.f[k10 - 1] / psf.f[0]) / (raw.f[k10] / raw.f[1]);
check('shape kept (f(10 nm)/f(1 nm) as in the file)', Math.abs(ratio - 1) < 1e-12, ratio.toFixed(15));
const plain = await importBeamerPsf(xml, { name: 'plain.xml' });
check('an uncompressed XML file reads the same', plain.psf.r.length === psf.r.length && plain.psf.f.every((v, i) => v === psf.f[i]));
let threw = false; try { parseBeamerPsfXml('<root><a>1</a></root>'); } catch { threw = true; }
check('a file that is not a BEAMER PSF is refused', threw);
const tp = tablePSF({ r: Array.from(psf.r), f: Array.from(psf.f), meta: psf.meta, model: 'gauss-exp' });
check('usable as the project PSF (table + fit, label says BEAMER)', tp.r.length === 246 && tp.fit && /BEAMER/.test(psfLabel(tp)), psfLabel(tp));

// ------------------------------------------------------------------ the real job
section('ShapeMatrix_v2 — the GDS against JEOL\'s wrtest estimate');
const lib = readGds(new Uint8Array(rd('ShapeMatrix_v2.gds'))).library;
check('the GDS reads (a chip frame among 50 nm dots no longer overflows the overlap merge)', !!lib.cells.CHIP_8mm);
const csv = parseWrtestCSV(rd('frdr_ShapeMatrix_v2.csv', 'latin1'));
const L = csv.layers[0], pat = L.patterns[0], path0 = L.paths[0];
const sdf0 = est('parseSDF')(rd('frdr_ShapeMatrix_v2.sdf', 'latin1')).sequences[0];
const jdf0 = est('parseJDF')(rd('frdr_ShapeMatrix_v2.jdf', 'latin1'));
const pitch = sdf0.shotValue * P.pitchUnitNm;
const st = patternStats(lib, { fieldUm: P.fieldUm, subfieldUm: P.subfieldUm });
const jeolArea = pat['Shot count'] * pitch * pitch;
check('exposed area = JEOL shot count × pitch²', relErr(st.areaNm2, jeolArea) < 5e-4, `${(st.areaNm2 / 1e6).toFixed(0)} vs ${(jeolArea / 1e6).toFixed(0)} µm² (${(100 * relErr(st.areaNm2, jeolArea)).toFixed(3)} %)`);
const elib = est('parseGdsLibrary')(new Uint8Array(rd('ShapeMatrix_v2.gds'))); elib.spaSubfieldDb = P.subfieldUm * 1e-6 / elib.dbUnitM;
const eSel = est('selectionStats')(elib, 'CHIP_8mm', null);
check('figure count = the estimator\'s', Math.abs(st.figures - eSel.spa) < 1e-6 * eSel.spa, `${Math.round(st.figures)} vs ${Math.round(eSel.spa)} (JEOL's SPA count ${pat['Figure count(SPA)']}: ${(pat['Figure count(SPA)'] * P.time.figureOverheadS).toFixed(2)} s, a rounding error in the total)`);
check('writing fields close to JEOL\'s', Math.abs(st.fields - pat['Field count(pattern)']) <= 8, `${st.fields} vs ${pat['Field count(pattern)']} (${((st.fields - pat['Field count(pattern)']) * P.time.stageMoveS).toFixed(1)} s of stage time)`);

// the time model with JEOL's own inputs: its doses are assigned per layer in BEAMER, so take the
// mean modulation from its exposure time and check everything else
const tShot = sdf0.doseUCcm2 * pitch * pitch / (L['Standard current (nA)'] * 100);
check('shot time at the base dose = JEOL\'s', Math.abs(tShot * 1000 - L['Shot time by calculation (psec.)']) < 1, `${(tShot * 1000).toFixed(0)} ps vs ${L['Shot time by calculation (psec.)']} ps`);
const meanF = path0['Exposure time'] / (pat['Shot count'] * tShot * 1e-9);
const ranksJ = { ranks: [{ rank: 0, factor: meanF, pct: (meanF - 1) * 100, areaNm2: jeolArea }], baseDose: sdf0.doseUCcm2, single: false };
const tJ = writeTime({ stats: { ...st, areaNm2: jeolArea, figures: pat['Figure count(SPA)'], fields: pat['Field count(pattern)'] }, ranks: ranksJ, pitchNm: pitch, stdcurNA: L['Standard current (nA)'], ffocus: sdf0.ffocus, calprm: sdf0.calprm, instances: 1 }, P);
check('beam on', Math.abs(tJ.parts.exposure + tJ.parts.figures - path0['Exposure time']) <= 1.5, `${(tJ.parts.exposure + tJ.parts.figures).toFixed(1)} s vs ${path0['Exposure time']} s`);
check('initial calibration (CURRNT + HEIMAP)', tJ.parts.initial === L['INITIAL CALIB time'], `${tJ.parts.initial} s vs ${L['INITIAL CALIB time']} s`);
check('cyclic calibrations: count and time', tJ.cycles === L['CYCLIC CALIB count'] && Math.abs(tJ.parts.cyclic - L['CYCLIC CALIB time']) <= 2, `${tJ.cycles} × = ${tJ.parts.cyclic} s vs ${L['CYCLIC CALIB count']} × = ${L['CYCLIC CALIB time']} s`);
check('stage moves', Math.abs(tJ.parts.stage - L['Stage movement time']) <= 6, `${tJ.parts.stage.toFixed(1)} s vs ${L['Stage movement time']} s`);
check('layer time with loading within 1 % of JEOL\'s', relErr(tJ.withTransport, L['Total time(Layer)']) < 0.01, `${tJ.withTransport.toFixed(0)} s vs ${L['Total time(Layer)']} s (${(100 * (tJ.withTransport - L['Total time(Layer)']) / L['Total time(Layer)']).toFixed(2)} %)`);

// ------------------------------------------------------------------ files
section('Job files');
const modJ = jdf0.modulations.MOD001;
const ranksFromJdf = { ranks: Object.keys(modJ).map(Number).sort((a, b) => a - b).map((k) => ({ rank: k, pct: modJ[k], factor: 1 + modJ[k] / 100, areaNm2: 1 })), single: false, baseDose: 1000, worstRounding: 0 };
const job0 = { jdfName: 'frdr_shapematrix_v2', jobName: 'WAFER', waferIn: 3, path: 'DRF5M', array: { x0: 0, nx: 1, dx: 0, y0: 0, ny: 1, dy: 0 }, v30: 'frdr_ShapeMatrix_v2.v30', stdcurNA: 13.2, ranks: ranksFromJdf,
  magazine: 'WAFER', shelf: 6, slot: '3C', calprm: '12na_ap6', baseDose: 1000, shotN: 50, ffocus: true, offset: [0, 0] };
const J = jdfText(job0), Sd = sdfText(job0);
const modBlock = (t) => t.split(/\r?\n/).filter((l) => /MODULAT|^-\s/.test(l)).map((l) => l.trim()).join('\n');
check('MODULAT lines identical to the DTU job\'s JDF (81 ranks)', modBlock(J) === modBlock(rd('frdr_ShapeMatrix_v2.jdf', 'latin1')), modBlock(J).split('\n')[0]);
const jr = est('parseJDF')(J), sr = est('parseSDF')(Sd).sequences[0];
check('the .jdf reads back (estimator parser): job, path, array, pattern, STDCUR, modulation', jr.jobName === 'WAFER' && jr.substrateSizeInches === 3 && jr.path === 'DRF5M' && jr.arrays[0].Nx === 1 && jr.layers[1].patterns[1].v30File === 'frdr_ShapeMatrix_v2.v30' && jr.layers[1].stdcurNA === 13.2 && jr.arrays[0].assignments[0].modulation === 'MOD001' && Object.keys(jr.modulations.MOD001).length === 81);
check('the .sdf reads back: magazine, shelf, slot, JDF, CALPRM, FFOCUS, dose, pitch', est('parseSDF')(Sd).magazineName === 'WAFER' && sr.shelf === 6 && sr.slot === '3C' && sr.jdfFile === 'frdr_shapematrix_v2' && sr.calprm === '12na_ap6' && sr.ffocus && sr.doseUCcm2 === 1000 && sr.pitchNm === 12.5);
check('the .sdf has the lines of the DTU job\'s .sdf', ['MAGAZIN', '#6', '%3C', "JDF 'frdr_shapematrix_v2',1", 'ACC 100', "CALPRM '12na_ap6'", 'DEFMODE 2', 'FFOCUS', 'RESIST 1000', 'SHOT A,50', 'OFFSET(0,0)', 'END 6'].every((k) => Sd.includes(k)));
const job2 = { ...job0, array: { x0: -750, nx: 3, dx: 500, y0: 250, ny: 2, dy: 750 }, ranks: { ...ranksFromJdf, single: true } };
const j2 = est('parseJDF')(jdfText(job2));
check('an array of copies: 3 × 2 positions, single dose without a MODULAT table', j2.arrays[0].assignments[0].positionsUm.length === 6 && !Object.keys(j2.modulations).length && /ASSIGN P\(1\) -> \(\*,\*\)/.test(jdfText(job2)));
const bad = checkPlan({ ...job0, magazine: 'my wafer', jdfName: 'Has Capitals', calprm: '7na_ap9' }, null, P);
check('the file-name rules and an unknown CALPRM are reported', bad.filter((c) => c.level === 'error').length === 2 && bad.some((c) => /CALPRM/.test(c.text)), bad.map((c) => c.text).join(' | '));
const fast = writeTime({ stats: { areaNm2: 1e8, figures: 10, fields: 1 }, ranks: { ranks: [{ factor: 0.7, areaNm2: 1e8 }], baseDose: 300 }, pitchNm: 4, stdcurNA: 66, ffocus: false, calprm: '60na_ap8', instances: 1 }, P);
check('a shot below 10 ns is an error', fast.warnings.some((w) => w.level === 'error' && /10 ns/.test(w.text)), `${fast.shortestShotNs.toFixed(2)} ns`);

// ------------------------------------------------------------------ doses from the Workbench
section('Doses from the Workbench: design shapes, arrays, dose classes');
const wl = makeLibrary('T');
wl.layers.push({ key: '3/0', name: 'e', color: '#000', visible: true, purpose: 'exposure' });
const top = wl.cells[wl.top], arr = makeCell('E'); wl.cells.E = arr;
top.shapes.push(makeRect(0, 0, 500, 500, 200));                              // 1 µm² at 200
top.shapes.push(makeRect(5000, 0, 1000, 500, 100, '3/0'));                   // 2 µm² at 100
const marked = makeRect(0, 9000, 5000, 5000, 100, '10/0'); top.shapes.push(marked);   // marker: not written
arr.shapes.push(makeRect(0, 0, 250, 250, 100));                              // 0.25 µm² at 100 …
top.refs.push({ ...makeRef('E', { x: 20000, y: 0, cols: 4, rows: 3, colStep: [2000, 0], rowStep: [0, 2000] }), doseScale: 1.5 }); // … ×12 at 150
const ws = patternStats(wl);
const want = [[100, 2e6], [150, 3e6], [200, 1e6]];
check('area per dose (array × doseScale, markers left out)', ws.doses.length === 3 && want.every(([d, a], i) => ws.doses[i].dose === d && Math.abs(ws.doses[i].areaNm2 - a) < 1e-6), JSON.stringify(ws.doses.map((d) => [d.dose, d.areaNm2 / 1e6])));
check('layers per dose', JSON.stringify(ws.doses.map((d) => d.layers)) === JSON.stringify([['3/0'], ['1/0'], ['1/0']]) && ws.skippedLayers.includes('10/0'));
const rk = doseRanks(ws.doses, 100);
check('ranks: one per dose, % of the base dose', rk.ranks.map((r) => r.pct).join() === '0,50,100' && !rk.single);
const many = Array.from({ length: 1000 }, (_, i) => ({ dose: 100 * 1.001 ** i, areaNm2: 1 }));
const rq = doseRanks(many, 100, { maxRanks: 64 });
check('more doses than ranks: log-spaced levels, rounding reported', rq.ranks.length === 64 && rq.quantized && rq.worstRounding < 0.01, `${rq.ranks.length} ranks, worst ${(100 * rq.worstRounding).toFixed(2)} %`);
const fl = makeLibrary('W'); const ft = fl.cells[fl.top];
const classes = [80, 100, 125, 160];
for (const [c, w] of [[0, 1], [2, 2], [3, 1]]) ft.shapes.push({ ...makePoly([[0, 0], [w * 1000, 0], [w * 1000, 1000], [0, 1000]], 100), doseClass: c, writeDose: classes[c] });
const fr = doseRanks(patternStats(fl).doses, 100, { levels: classes });
check('dose classes: rank k = class k, the unused class kept', fr.ranks.length === 4 && fr.ranks.map((r) => r.rank).join() === '0,1,2,3' && fr.ranks[1].areaNm2 === 0 && fr.ranks[2].areaNm2 === 2e6 && fr.ranks.map((r) => r.pct).join() === '-20,0,25,60');
const sw = currentSweep({ stats: ws, ranks: rk, pitchNm: 4, ffocus: false, calprm: '2na_ap4', instances: 1 }, P);
check('the current sweep: faster at higher current, the 10 ns limit marked', sw.length === P.calprm.length && sw[0].total > sw[sw.length - 1].total && sw.some((c) => !c.ok) && sw.some((c) => c.ok));
const noFF = writeTime({ stats: { areaNm2: 1e8, figures: 10, fields: 1 }, ranks: { ranks: [{ factor: 1, areaNm2: 1e8 }], baseDose: 300 }, pitchNm: 4, stdcurNA: 2.2, ffocus: false, path: 'DRF5M', calprm: '2na_ap4', instances: 1 }, P);
check('DRF5M makes the height map at the start with or without FFOCUS (FFOCUS only refocuses per field)', noFF.parts.initial === P.time.initialCurrntS + P.time.initialHeimapS, `${noFF.parts.initial} s`);

process.exitCode = summary('G9 JEOL module') ? 1 : 0;
