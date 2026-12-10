// Example project: DC SQUIDs with Al/AlOx/Al Josephson junctions, as fabricated in the DTU 10855
// course project "Fabrication and Characterization of SQUIDs" (Lapoudi, Molla, Jeppesen, December 2026).
// DOM-free: tools/make-examples.mjs writes it to ../projects/, and gate g21 rebuilds it.
//
// THE LAYOUT (Pattern Studio) — from the report's §2.1 and its figures 2.1–2.3, 3.2, 3.8–3.9, A.3–A.6:
//   a 100 mm wafer of 60 chips of 10 × 10 mm (0.05 mm dicing kerf; rows of 6, 8, 8, 8, 8, 8, 8, 6),
//   columns A–H, rows 1–8 from the top; on every chip 9 × 5 SQUIDs, 575 µm from the chip edge:
//     rows R0–R8     junction wire width W = 20, 50, 100, 250, 500, 750, 1000, 1500, 2000 nm
//     columns C0–C4  loop area 1000, 1600, 2400, 3200, 4000 µm² = 20 µm × 50, 80, 120, 160, 200 µm
//   → 2700 SQUIDs. Three layers, written one after the other:
//     1/0  electrodes, maskless UV lithography (MLA), Ti/Au lift-off — a UV layer (purpose 'uv')
//     2/0  junction layer 1, EBL I, Al lift-off
//     3/0  junction layer 2, EBL II, Al lift-off
// A SQUID: two 500 µm bond pads with 200 µm × 40 µm leads, 50 µm apart. EBL I lays an Al patch over
// the left lead's tip and the loop's left side, a vertical wire; EBL II the patch on the right lead,
// the loop's right side and two arms that cross over the left wire: two cross junctions of W × W,
// in parallel, around a loop of 20 µm × L. The report gives the parameters and the pictures, not the
// drawing: lead and patch sizes are read from the figures (2.3, 3.2, 3.8, A.5), and the device and
// chip labels (written in Au on the real chips) are left out — the chip names are on a marker layer.
//
// THE PROCESS (Fab Studio), the report's §2.2–2.9, step for step, in flows on four device areas of
// chip D3 — the chip measured in the cryostat; its C1 devices have the 1600 µm² loop of the report's
// Fig. A.8. Not modelled: deposition rates and film roughness (Table 4.1), Al hillocks from the 200 °C
// ALD, ultrasonic lift-off damage, alignment errors, and the ALD Al₂O₃ that the developer (TMAH) eats.

import { makeLibrary, makeCell, DEVICE_LAYER, HRES_LAYER } from '../geom/library.js';
import { defaultPsfSettings } from '../project.js';
import { BUILTIN_RESISTS } from '../resists/builtin.js';
import { LIBRARY_PRESETS, RESIST_PRESETS } from '../fab/materials.js';
import { correctPerShape, applyCorrection } from '../pec/pershape.js';

const um = (v) => Math.round(v * 1000 * 1000) / 1000;   // µm → nm, kept exact to the pm

export const SQUID = {
  wafer: { diameterMm: 100, flatMm: 32.5, chipMm: 10, kerfMm: 0.05, rows: [6, 8, 8, 8, 8, 8, 8, 6], cols: 'ABCDEFGH' },
  edgeUm: 575,                                                   // chip edge to the nearest device
  widthsNm: [20, 50, 100, 250, 500, 750, 1000, 1500, 2000],      // R0..R8
  loopAreasUm2: [1000, 1600, 2400, 3200, 4000],                  // C0..C4
  loopWidthUm: 20,
  pad: { size: 500, leadLen: 200, leadW: 40, gap: 50 },          // µm
  patch: { w: 25, h: 30, overlap: 10 },                          // µm: the Al patch over a lead tip
  overshootUm: 2,                                                // EBL II's arms run past the EBL I wire
  dose: { uv: 300, ebl: 300 },                                   // mJ/cm² (MLA), µC/cm² (BEAMER base dose)
  chip: 'D3',
};
export const loopLengthUm = (c) => SQUID.loopAreasUm2[c] / SQUID.loopWidthUm;

const L_UV = '1/0', L_E1 = '2/0', L_E2 = '3/0', L_MARK = '10/0';

function shapes() {
  let n = 0;
  const id = () => `sq${(++n).toString(36)}`;
  const rect = (layer, x1, x2, y1, y2, dose) => ({ id: id(), kind: 'rect', layer, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rot: 0, hw: Math.abs(x2 - x1) / 2, hh: Math.abs(y2 - y1) / 2, dose, writeDose: null, groupId: null });
  const poly = (layer, pts, dose = 0) => {
    let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= pts.length; cy /= pts.length;
    return { id: id(), kind: 'poly', layer, cx, cy, rot: 0, pts: pts.map(([x, y]) => [x - cx, y - cy]), dose, writeDose: null, groupId: null };
  };
  return { rect, poly, id };
}

// One SQUID, centred on its loop (nm). r: row (wire width), c: column (loop area).
function deviceCell(S, r, c) {
  const W = SQUID.widthsNm[r], L = um(loopLengthUm(c)), half = um(SQUID.loopWidthUm / 2), P = SQUID.pad, Q = SQUID.patch;
  const tip = um(P.gap / 2), leadEnd = tip + um(P.leadLen), padEnd = leadEnd + um(P.size), dU = SQUID.dose.uv, dE = SQUID.dose.ebl;
  const cell = makeCell(`SQUID_R${r}C${c}`);
  const s = cell.shapes;
  for (const sg of [-1, 1]) {
    // electrodes: bond pad and lead (MLA, Ti/Au)
    s.push(S.rect(L_UV, sg * leadEnd, sg * padEnd, -um(P.size / 2), um(P.size / 2), dU));
    s.push(S.rect(L_UV, sg * tip, sg * leadEnd, -um(P.leadW / 2), um(P.leadW / 2), dU));
  }
  // EBL I: patch over the left lead's tip, and the loop's left side
  const pO = tip + um(Q.overlap);
  s.push(S.rect(L_E1, -pO, -half, -um(Q.h / 2), um(Q.h / 2), dE));
  const ext = L / 2 + um(SQUID.overshootUm);
  s.push(S.rect(L_E1, -half - W / 2, -half + W / 2, -ext, ext, dE));
  // EBL II: patch over the right lead's tip, the loop's right side, and the two arms over the left wire
  s.push(S.rect(L_E2, half, pO, -um(Q.h / 2), um(Q.h / 2), dE));
  s.push(S.rect(L_E2, half - W / 2, half + W / 2, -L / 2 - W / 2, L / 2 + W / 2, dE));
  for (const sg of [-1, 1]) s.push(S.rect(L_E2, -half - um(SQUID.overshootUm), half, sg * L / 2 - W / 2, sg * L / 2 + W / 2, dE));
  return cell;
}

// device centres in a chip (nm, chip centred on 0)
export function deviceCentre(r, c) {
  const chip = um(SQUID.wafer.chipMm * 1000), P = SQUID.pad, e = um(SQUID.edgeUm);
  const halfW = um(P.gap / 2 + P.leadLen + P.size), halfH = um(P.size / 2);
  const x0 = -chip / 2 + e + halfW, x1 = chip / 2 - e - halfW, y0 = chip / 2 - e - halfH, y1 = -chip / 2 + e + halfH;
  return [x0 + ((x1 - x0) * c) / (SQUID.loopAreasUm2.length - 1), y0 + ((y1 - y0) * r) / (SQUID.widthsNm.length - 1)];
}

// chip centres on the wafer: name → [x, y] (nm)
export function chipCentres() {
  const pitch = um((SQUID.wafer.chipMm + SQUID.wafer.kerfMm) * 1000), rows = SQUID.wafer.rows, nc = SQUID.wafer.cols.length, out = {};
  rows.forEach((n, j) => {
    const first = (nc - n) / 2;
    for (let i = 0; i < n; i++) {
      const col = first + i;
      out[`${SQUID.wafer.cols[col]}${j + 1}`] = [(col - (nc - 1) / 2) * pitch, ((rows.length - 1) / 2 - j) * pitch];
    }
  });
  return out;
}

// seven-segment characters (A–H, 0–9) as rectangles, for the chip names on the marker layer
const SEG = { A: 'abcefg', B: 'cdefg', C: 'adef', D: 'bcdeg', E: 'adefg', F: 'aefg', G: 'acdef', H: 'bcefg',
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function glyphs(S, text, x, y, h, layer) {
  const w = h / 2, t = h / 9, out = [];
  [...text].forEach((ch, k) => {
    const ox = x + k * (w + 2.5 * t), segs = SEG[ch] || '';
    const H = (yy) => S.rect(layer, ox, ox + w, yy - t / 2, yy + t / 2, 0), V = (xx, ya, yb) => S.rect(layer, xx - t / 2, xx + t / 2, ya, yb, 0);
    for (const sg of segs) out.push(
      sg === 'a' ? H(y + h) : sg === 'g' ? H(y + h / 2) : sg === 'd' ? H(y)
      : sg === 'b' ? V(ox + w, y + h / 2, y + h) : sg === 'c' ? V(ox + w, y, y + h / 2) : sg === 'e' ? V(ox, y, y + h / 2) : V(ox, y + h / 2, y + h));
  });
  return out;
}

// the UV layer's alignment crosses (for EBL I and II) and MLA resolution marks, per chip
function chipMarks(S, cell) {
  const chip = um(SQUID.wafer.chipMm * 1000), dU = SQUID.dose.uv;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const cx = sx * (chip / 2 - um(250)), cy = sy * (chip / 2 - um(250)), a = um(75), w = um(5);
    cell.shapes.push(S.rect(L_UV, cx - a, cx + a, cy - w, cy + w, dU), S.rect(L_UV, cx - w, cx + w, cy - a, cy - w, dU), S.rect(L_UV, cx - w, cx + w, cy + w, cy + a, dU));
  }
  // the report's lithography test marks (Fig. 3.3, 3.4): five lines each way at 3 … 1 µm
  [3, 2.5, 2, 1.75, 1.5, 1.25, 1].forEach((wu, k) => {
    const y = chip / 2 - um(110) - k * um(55), w = um(wu);
    for (let i = 0; i < 5; i++) {
      cell.shapes.push(S.rect(L_UV, -um(80), -um(40), y - i * 2 * w, y - i * 2 * w - w, dU));
      cell.shapes.push(S.rect(L_UV, um(10) + i * 2 * w, um(10) + i * 2 * w + w, y - um(40), y, dU));
    }
  });
  // half the dicing kerf around the chip (the neighbour holds the other half)
  const h = chip / 2, k = um(SQUID.wafer.kerfMm * 1000 / 2);
  cell.shapes.push(S.rect(L_MARK, -h - k, h + k, h, h + k, 0), S.rect(L_MARK, -h - k, h + k, -h - k, -h, 0), S.rect(L_MARK, -h - k, -h, -h, h, 0), S.rect(L_MARK, h, h + k, -h, h, 0));
}

// the wafer edge with its primary flat, as a thin keyhole ring on the marker layer
function waferEdge(S) {
  const R = um(SQUID.wafer.diameterMm * 500), t = um(200), yf = -Math.sqrt(R * R - (um(SQUID.wafer.flatMm * 500)) ** 2);
  // outer contour: from the flat's right end round the top to its left end; inner contour back, offset by t
  const arc = (r, yflat) => { const th0 = Math.asin(Math.max(-1, Math.min(1, yflat / r))), pts = []; const n = 240; for (let i = 0; i <= n; i++) { const th = th0 + ((Math.PI - 2 * th0) * i) / n; pts.push([r * Math.cos(th), r * Math.sin(th)]); } return pts; };
  // angles measured from +x, counter-clockwise; the flat at y = yf (negative): th0 = asin(yf / r) < 0, so the
  // arc runs from th0 (lower right) over the top to π − th0 (lower left)
  // outer contour: the arc, then back along the flat; a zero-width slit to the inner contour, which runs along
  // its flat and back over the top (the other way round), so the ring and the flat are one simple polygon
  const outer = arc(R, yf), inner = arc(R - t, yf + t);
  return S.poly(L_MARK, [...outer, outer[0], inner[0], ...inner.slice().reverse()]);
}

export function squidLibrary() {
  const S = shapes();
  const lib = makeLibrary('SQUID_10855', 'WAFER');
  lib.layers = [
    { key: L_UV, name: 'Electrodes — MLA, Ti/Au lift-off', color: '#c99a06', visible: true, purpose: 'uv' },
    { key: L_E1, name: 'Junction layer 1 — EBL I, Al', color: '#2f6fd6', visible: true, purpose: 'exposure' },
    { key: L_E2, name: 'Junction layer 2 — EBL II, Al', color: '#d6532f', visible: true, purpose: 'exposure', exposure: 2 },   // a new resist after EBL I's lift-off
    { key: L_MARK, name: 'Wafer, chips, dicing lanes (not exposed)', color: '#7a7a7a', visible: true, purpose: 'marker' },
    { key: DEVICE_LAYER, name: 'Device areas (Fab Studio)', color: '#c9a400', visible: true, purpose: 'device' },
    { key: HRES_LAYER, name: 'High-resolution PEC zones', color: '#d0368a', visible: true, purpose: 'hres' },
  ];
  const chip = makeCell('CHIP');
  for (let r = 0; r < SQUID.widthsNm.length; r++) for (let c = 0; c < SQUID.loopAreasUm2.length; c++) {
    const d = deviceCell(S, r, c);
    lib.cells[d.name] = d;
    const [x, y] = deviceCentre(r, c);
    chip.refs.push({ id: S.id(), cell: d.name, x, y, rot: 0, mag: 1, mirrorX: false, cols: 1, rows: 1, colStep: [0, 0], rowStep: [0, 0] });
  }
  chipMarks(S, chip);
  lib.cells.CHIP = chip;
  const top = lib.cells.WAFER, pitch = um((SQUID.wafer.chipMm + SQUID.wafer.kerfMm) * 1000), cc = chipCentres();
  // one array per row of chips
  SQUID.wafer.rows.forEach((n, j) => {
    const first = cc[`${SQUID.wafer.cols[(SQUID.wafer.cols.length - n) / 2]}${j + 1}`];
    top.refs.push({ id: S.id(), cell: 'CHIP', x: first[0], y: first[1], rot: 0, mag: 1, mirrorX: false, cols: n, rows: 1, colStep: [pitch, 0], rowStep: [0, 0] });
  });
  // chip names (marker layer, in the kerf-side margin at the top left of each chip)
  const half = um(SQUID.wafer.chipMm * 500);
  for (const [name, [x, y]] of Object.entries(cc)) top.shapes.push(...glyphs(S, name, x - half + um(450), y + half - um(420), um(300), L_MARK));
  top.shapes.push(waferEdge(S));
  // device areas on chip D3 (Fab Studio samples)
  const [chx, chy] = cc[SQUID.chip];
  const area = (name, r, c, dx1, dx2, dy1, dy2) => {
    const [x, y] = deviceCentre(r, c), a = S.rect(DEVICE_LAYER, chx + x + um(dx1), chx + x + um(dx2), chy + y + um(dy1), chy + y + um(dy2), 0);
    a.name = name; top.shapes.push(a); return a;
  };
  const Lc1 = loopLengthUm(1), xJ = -SQUID.loopWidthUm / 2;      // the left wire; the upper junction at y = +L/2
  const areas = {
    j500: area(`${SQUID.chip}R4C1 junction, W 500 nm (3D)`, 4, 1, xJ - 0.75, xJ + 0.75, Lc1 / 2 - 0.75, Lc1 / 2 + 0.75),
    j50: area(`${SQUID.chip}R1C1 junction, W 50 nm (3D)`, 1, 1, xJ - 0.3, xJ + 0.3, Lc1 / 2 - 0.3, Lc1 / 2 + 0.3),
    loop: area(`${SQUID.chip}R8C1 along the upper arm, W 2 µm (2D)`, 8, 1, -14, 14, Lc1 / 2 - 0.5, Lc1 / 2 + 0.5),
    contact: area(`${SQUID.chip}R8C1 Au lead to Al wire (2D)`, 8, 1, -45, -5, -0.5, 0.5),
  };
  return { lib, areas };
}

// ---------------------------------------------------------------- the process
// CSAR (AR-P 6200.09) from the resist library: the DTU-measured curve at 100 kV, moved by the library's
// model to the film and developer used here (ZED-N50, which the library notes leaves residues at DTU —
// the report's Fig. 3.5).
function csarSpin(thicknessNm) {
  const r = BUILTIN_RESISTS.find((x) => x.id === 'CSAR'), d = r.datasets.find((x) => x.id === 'dtu-100kV-188nm'), P = LIBRARY_PRESETS.CSAR, c = d.conditions;
  return { thickness: thicknessNm, type: 'positive', resist: 'CSAR', dose: RESIST_PRESETS.CSAR.dose, contrast: +d.fit.gamma.toFixed(2), soft: Math.round(100 * d.fit.round) / 100, D100: +d.fit.D100.toPrecision(3),
    darkErosion: P.darkErosion, sidewall: 90, scum: P.scum, clearFrac: 0.5, devTime: c.timeS, calDeveloper: c.developer, calTimeS: c.timeS, calTempC: c.tempC,
    lib: 'CSAR', curveId: d.id, calThicknessNm: c.thicknessNm, calKV: c.kV, extras: {}, calExtras: {} };
}
function nlofSpin(thicknessNm) {
  const p = RESIST_PRESETS.NLOF2020;
  return { thickness: thicknessNm, type: 'negative', resist: 'NLOF2020', dose: p.dose, contrast: p.contrast, soft: 1, D100: p.D100, darkErosion: p.darkErosion, sidewall: p.sidewall, scum: p.scum, clearFrac: 0.5,
    devTime: p.cal.timeS, calDeveloper: p.cal.developer, calTimeS: p.cal.timeS, calTempC: p.cal.tempC };
}
const develop = (target, developer, devTime = 60, tempC = 21) => ({ type: 'develop', params: { targetResist: target, developer, devTime, tempC, kV: 100 } });
const dep = (material, thickness, method = 'directional') => ({ type: 'deposit', params: { material, thickness, method } });

// the electrodes: §2.4 (the corrected run: inverted pattern, 10 nm Ti + 80 nm Au)
export function electrodeSteps({ invert = true, ti = 10, au = 80 } = {}) {
  return [
    { type: 'spinresist', params: nlofSpin(2000) },                                          // AZ nLOF 2020, 2 µm, softbake 60 s 110 °C
    { type: 'uv_expose', params: { source: 'layout', scale: 1, pattern: 'layout', layer: L_UV, ...(invert ? { invert: true } : {}) } }, // MLA2, 300 mJ/cm²
    develop('NLOF2020', 'TMAH238'),                                                          // PEB 60 s 110 °C, AZ 726 MIF (TMAH)
    { type: 'descum', params: { time: 300, rate: 0.5, grSecPerML: 30 } },                    // plasma asher, 5 min
    dep('TI', ti), dep('AU', au),                                                            // e-beam evaporator (Temescal)
    { type: 'liftoff', params: {} },                                                         // NMP (Remover 1165), IPA rinse
  ];
}
// The EBL dose scale. The layout holds the report's 300 µC/cm² base dose, corrected as BEAMER did (every
// edge gets ½ of it). In the lab that over-exposed every width (SEM: 50 → 74.8, 500 → 552, 2000 → 2038 nm; AFM
// 1000 → 1050 nm): the developer also dissolves sideways into an edge's partly exposed resist, so a line opens
// where it gets about D₀–D₅₀. Fab Studio develops column by column, so a line opens only where it gets D₁₀₀
// (here 294 µC/cm², CSAR moved to 250 nm and ZED-N50): × 2 stands in for the lateral development. With it every
// width opens as on the report's chips, at the drawn width within a voxel; the further 25–50 nm of widening is
// not reproduced (test/probe-squid-calib.mjs: widths do not grow before × 2.5).
export const EBL_SCALE = 2;
// one EBL layer: CSAR, 20 nm thermal Al against charging, expose, Al off in TMAH, develop, Al, lift-off
function eblSteps(layer, csarNm, { descum = false } = {}) {
  return [
    { type: 'spinresist', params: csarSpin(csarNm) },                                        // AR-P 6200.09
    dep('AL', 20),                                                                           // thermal evaporator, 1 Å/s
    { type: 'expose', params: { source: 'layout', scale: EBL_SCALE, pattern: 'layout', layer } }, // JBX-9500, 300 µC/cm² base dose, PEC
    { type: 'etch_wet', params: { target: 'AL', depth: 25 } },                               // TMAH, (1001) SP60s
    develop('CSAR', 'ZEDN50'),                                                               // ZED-N50, 60 s
    ...(descum ? [{ type: 'descum', params: { time: 10, rate: 0.5, grSecPerML: 30 } }] : []),
    dep('AL', 100),                                                                          // 10-pocket e-beam evaporator
    { type: 'liftoff', params: {} },                                                         // NMP (Remover 1165), IPA rinse
  ];
}
// as in the report: native AlOx on the first Al (lift-off in air), then 10 ALD cycles (2.3 nm measured)
export function reportSteps() {
  return [
    ...electrodeSteps(),
    ...eblSteps(L_E1, 250),
    { type: 'oxidize', params: { material: 'AL', thickness: 2 } },                          // native oxide, in air
    dep('AL2O3', 2.3, 'ald'),                                                                // ALD, 10 cycles, 200 °C
    ...eblSteps(L_E2, 500),
    { type: 'oxidize', params: { material: 'AL', thickness: 2 } },                          // native oxide on the finished device
  ];
}
// the report's conclusions (§4.1): descum before each Al deposition; remove the native oxide (Ar milling)
// and keep the sample in vacuum, then 10 ALD cycles (≈ 1 nm) at 100 °C instead of 200 °C (no hillocks — not
// modelled anyway)
export function improvedSteps() {
  return [
    ...electrodeSteps(),
    ...eblSteps(L_E1, 250, { descum: true }),
    { type: 'oxidize', params: { material: 'AL', thickness: 2 } },                          // native oxide after lift-off
    { type: 'etch_rie', params: { target: 'AL2O3', depth: 3, selectivity: 10 } },           // Ar ion milling removes it
    dep('AL2O3', 1, 'ald'),                                                                  // 10 ALD cycles ≈ 1 nm, at 100 °C
    ...eblSteps(L_E2, 500, { descum: true }),
    { type: 'oxidize', params: { material: 'AL', thickness: 2 } },
  ];
}

// Proximity correction as BEAMER did it for the report (§2.5): a PSF for the stack, every shape a dose so that
// its edge gets half the base dose (per-shape correction, core/pec/pershape.js), each EBL layer on its own —
// they are two exposures. → {layer: {objects, converged, maxRatioError}}
export function correctSquid(project) {
  const out = {};
  for (const layer of [L_E1, L_E2]) {
    const r = correctPerShape({ ...project, library: { ...project.library, onlyLayer: layer } });
    applyCorrection(project.library, r.doses);
    out[layer] = { objects: r.controls.length, converged: r.converged, iterations: r.iterations, maxRatioError: Math.max(...r.controls.map((c) => Math.abs(c.ratio - 1))) };
  }
  return out;
}

export function squidProject({ psf: psfIn = null } = {}) {
  const { lib, areas } = squidLibrary();
  // 600 nm wet thermal oxide on Si (§2.3); 1 nm vertical voxels for the 2 nm oxides; head-room for 2 µm nLOF
  const substrate = { si: 50, ox: 600, poly: 0, met: 0, headroom: 2200, nmVert: 1 };
  const recipe = (area, mode, budgetIdx, steps) => ({ substrate, sample: { source: 'area', areaId: area.id, areaName: area.name, mode, budgetIdx }, steps });
  const flows = [
    { id: 'f1', name: 'As in the report — junction, W 500 nm (3D)', recipe: recipe(areas.j500, '3d', 0, reportSteps()) },
    { id: 'f2', name: 'As in the report — along the loop arm, W 2 µm (2D)', recipe: recipe(areas.loop, '2d', 1, reportSteps()) },
    { id: 'f3', name: 'As in the report — Au lead to Al wire (2D)', recipe: recipe(areas.contact, '2d', 1, reportSteps()) },
    { id: 'f4', name: 'As in the report — junction, W 50 nm (3D)', recipe: recipe(areas.j50, '3d', 0, reportSteps()) },
    { id: 'f5', name: 'With the report\'s fixes — junction, W 500 nm (3D)', recipe: recipe(areas.j500, '3d', 0, improvedSteps()) },
    { id: 'f6', name: 'The first MLA run: pattern not inverted (2D)', recipe: recipe(areas.contact, '2d', 1, electrodeSteps({ invert: false })) },
  ];
  // the Monte Carlo PSF of the stack (100 kV; 250 nm CSAR on 600 nm SiO₂ on Si), run by test/run-squid-mc.mjs
  const psf = psfIn || { ...defaultPsfSettings(), mode: 'mc', energyKeV: 100, substrate: 'Si', resistNm: 250,
    mcSettings: { energyKeV: 100, beamA: 8, resist: 'CSAR', resistNm: 250, film: 'SiO2', filmNm: 600, substrate: 'Si', model: 'gauss-exp', maxElectrons: 200000, targetErrPct: 1, Ecut: 0.5, physics: 'default', threads: null, seed: 1 } };
  return {
    library: lib, psf, view: null,
    settings: { fabLevel: 'advanced' },
    fab: { flows, active: 'f1', wafer: { surface: '100', flat: null, rot: 0 } },
    notes: 'DC SQUIDs, Al/AlOx/Al junctions — DTU 10855 course project (Lapoudi, Molla, Jeppesen, Dec 2026). See src/core/examples/squid.js.',
  };
}
