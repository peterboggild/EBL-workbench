// Fab Studio materials (ported unchanged from the Micro and Nanofabrication Studio v2, l.727–793
// and l.1602–1609). The numeric ids are part of saved recipes and of the voxel grid, so they
// must not change. Ids 28–35: the resist library's resists not in the studio (2026-10-07).

import { BUILTIN_RESISTS, DEV_NAMES } from '../resists/builtin.js';

export const M = {
  AIR: 0, RESIST: 1, RESIST_EXP: 2, METAL: 3, POLYSI: 4, SIO2: 5, SI3N4: 6, SI: 7,
  PMMA: 8, PMMA_EXP: 9, CSAR: 10, CSAR_EXP: 11, MEDUSA: 12, MEDUSA_EXP: 13,
  S1813: 14, S1813_EXP: 15, AZ5214E: 16, AZ5214E_EXP: 17, SU8: 18, SU8_EXP: 19, MAN2400: 20, MAN2400_EXP: 21,
  GRAPHENE: 22, MOS2: 23, HBN: 24, AU: 25, CR: 26, AL: 27,
  ZEP: 28, ZEP_EXP: 29, HSQ: 30, HSQ_EXP: 31, MREBL: 32, MREBL_EXP: 33, ARN7520: 34, ARN7520_EXP: 35,
  PMMA50K: 36, PMMA50K_EXP: 37, ARP617: 38, ARP617_EXP: 39,
  // high-k ALD dielectrics (2026-11-16)
  HFO2: 40, TIO2: 41,
  // Al/AlOx/Al Josephson junctions (2026-12-09): Ti adhesion layer, Al₂O₃ (ALD or Al's own oxide),
  // AZ nLOF 2020 (negative UV lift-off resist)
  TI: 42, AL2O3: 43, NLOF2020: 44, NLOF2020_EXP: 45,
};

export const MAT_NAMES = ['Air', 'Resist', 'Resist (exposed)', 'Metal', 'Poly-Si', 'SiO₂', 'Si₃N₄', 'Si',
  'PMMA', 'PMMA (exposed)', 'CSAR', 'CSAR (exposed)', 'MEDUSA', 'MEDUSA (exposed)',
  'S1813', 'S1813 (exposed)', 'AZ5214E', 'AZ5214E (exposed)', 'SU-8', 'SU-8 (exposed)', 'ma-N 2400', 'ma-N 2400 (exposed)',
  'Graphene', 'MoS₂', 'hBN', 'Au', 'Cr', 'Al',
  'ZEP 520A', 'ZEP 520A (exposed)', 'HSQ', 'HSQ (exposed)', 'mr-EBL 6000', 'mr-EBL 6000 (exposed)', 'AR-N 7520', 'AR-N 7520 (exposed)', 'PMMA 50K', 'PMMA 50K (exposed)', 'AR-P 617', 'AR-P 617 (exposed)', 'HfO₂', 'TiO₂',
  'Ti', 'Al₂O₃ (AlOx)', 'AZ nLOF 2020', 'AZ nLOF 2020 (exposed)'];

export const MAT_COLOR = [
  [255, 255, 255], [255, 170, 195], [255, 120, 160], [180, 190, 210], [160, 140, 120], [140, 210, 245], [180, 230, 180], [168, 176, 188],
  [255, 190, 160], [235, 130, 100], [200, 175, 240], [155, 120, 210], [150, 225, 210], [95, 185, 170],
  [255, 236, 153], [234, 196, 72], [255, 214, 170], [239, 161, 95], [198, 255, 184], [119, 209, 100], [174, 235, 214], [103, 197, 173],
  [128, 128, 128], [245, 220, 80], [110, 165, 255], [222, 178, 74], [205, 209, 215], [130, 136, 150],
  [225, 195, 250], [175, 135, 228], [208, 228, 252], [145, 185, 238], [255, 205, 218], [226, 140, 165], [242, 226, 188], [206, 176, 112],
  [255, 222, 200], [242, 168, 140], [255, 240, 205], [236, 200, 120],
  [52, 168, 140], [125, 110, 190],
  // Ti a darker grey than Cr; Al₂O₃ salmon: a 2 nm barrier between two grey Al layers shows in a cross-section,
  // and a film that covers every surface does not turn the whole 3D view red
  [150, 152, 160], [236, 160, 140], [250, 200, 230], [214, 120, 180],
];

// step-param material names → M (METAL kept for legacy recipes)
export const MAT_MAP = { METAL: M.AU, AU: M.AU, CR: M.CR, AL: M.AL, POLYSI: M.POLYSI, SIO2: M.SIO2, SI3N4: M.SI3N4, SI: M.SI, GRAPHENE: M.GRAPHENE, MOS2: M.MOS2, HBN: M.HBN, HFO2: M.HFO2, TIO2: M.TIO2, TI: M.TI, AL2O3: M.AL2O3 };
export const RESIST_MAT_MAP = { PMMA: M.PMMA, CSAR: M.CSAR, MEDUSA: M.MEDUSA, S1813: M.S1813, AZ5214E: M.AZ5214E, SU8: M.SU8, MAN2400: M.MAN2400, ZEP: M.ZEP, HSQ: M.HSQ, MREBL: M.MREBL, ARN7520: M.ARN7520, PMMA50K: M.PMMA50K, ARP617: M.ARP617, NLOF2020: M.NLOF2020, custom: M.RESIST };

export const isMetal = (m) => m === M.AU || m === M.CR || m === M.AL || m === M.TI || m === M.METAL;
// What an oxidation step turns a material into (oxidize in engine.js): Al into its own Al₂O₃ (native
// oxide in air, or a controlled O₂ exposure — the classic Al/AlOx/Al junction barrier), Ti into TiO₂.
export const OXIDE_OF = { AL: { from: M.AL, to: M.AL2O3 }, TI: { from: M.TI, to: M.TIO2 } };
export const OXIDIZE_MATERIALS = { AL: 'Al → Al₂O₃ (AlOx)', TI: 'Ti → TiO₂' };
export const is2DFlakeMaterial = (m) => m === M.GRAPHENE || m === M.MOS2 || m === M.HBN;
export const isSF6Etchable = (m) => m === M.MOS2 || m === M.HBN;

const UNEXP = new Set([M.RESIST, M.PMMA, M.CSAR, M.MEDUSA, M.S1813, M.AZ5214E, M.SU8, M.MAN2400, M.ZEP, M.HSQ, M.MREBL, M.ARN7520, M.PMMA50K, M.ARP617, M.NLOF2020]);
const EXP = new Set([M.RESIST_EXP, M.PMMA_EXP, M.CSAR_EXP, M.MEDUSA_EXP, M.S1813_EXP, M.AZ5214E_EXP, M.SU8_EXP, M.MAN2400_EXP, M.ZEP_EXP, M.HSQ_EXP, M.MREBL_EXP, M.ARN7520_EXP, M.PMMA50K_EXP, M.ARP617_EXP, M.NLOF2020_EXP]);
export const isResistUnexp = (m) => UNEXP.has(m);
export const isResistExp = (m) => EXP.has(m);
export const isResist = (m) => UNEXP.has(m) || EXP.has(m);
export const toExposed = (m) => (UNEXP.has(m) ? m + 1 : m);
export const toUnexposed = (m) => (EXP.has(m) ? m - 1 : m);

export function resistPresetOf(m) {
  for (const [name, id] of Object.entries(RESIST_MAT_MAP)) if (name !== 'custom' && (m === id || m === id + 1)) return name;
  return 'custom';
}
export function isResistOfType(m, name) {
  const base = RESIST_MAT_MAP[name];
  if (!base) return isResist(m);
  return m === base || m === toExposed(base);
}

export const GRAPHENE_ML_NM = 0.34;

// {type, dose (suggested exposure), contrast γ, D100, darkErosion nm/min, sidewall °, scum nm, developers,
//  cal: the development the contrast curve belongs to — {developer, timeS, tempC}}
// The numbers are illustrative (the studio's teaching values), not a calibration of any one lab's
// process: a contrast curve holds only for the developer, time and temperature it was measured with.
export const RESIST_PRESETS = {
  PMMA:    { type: 'positive', dose: 500, contrast: 7,   D100: 450, darkErosion: 2,   sidewall: 90, scum: 2,   developers: ['MIBK_IPA', 'IPA'], cal: { developer: 'MIBK_IPA', timeS: 60, tempC: 21 } },
  // low molecular weight PMMA, the bottom of a double layer: ≈ 0.75 × 950K's dose, a little softer, dissolves faster
  PMMA50K: { type: 'positive', dose: 380, contrast: 5.5, D100: 340, darkErosion: 3,   sidewall: 90, scum: 2,   developers: ['MIBK_IPA', 'IPA'], cal: { developer: 'MIBK_IPA', timeS: 60, tempC: 21 } },
  CSAR:    { type: 'positive', dose: 300, contrast: 5,   D100: 250, darkErosion: 1.5, sidewall: 90, scum: 1,   developers: ['MIBK_IPA', 'IPA'], cal: { developer: 'MIBK_IPA', timeS: 60, tempC: 21 } },
  MEDUSA:  { type: 'negative', dose: 350, contrast: 10,  D100: 300, darkErosion: 0.5, sidewall: 90, scum: 0.5, developers: ['MIBK_IPA', 'IPA'], cal: { developer: 'MIBK_IPA', timeS: 60, tempC: 21 } },
  S1813:   { type: 'positive', dose: 90,  contrast: 2.5, D100: 95,  darkErosion: 4,   sidewall: 90, scum: 2,   developers: ['MF319', 'AZ400K'], cal: { developer: 'MF319', timeS: 60, tempC: 21 } },
  AZ5214E: { type: 'negative', dose: 70,  contrast: 2.2, D100: 85,  darkErosion: 3.5, sidewall: 90, scum: 2,   developers: ['AZ400K', 'MF319'], cal: { developer: 'AZ400K', timeS: 60, tempC: 21 } },
  SU8:     { type: 'negative', dose: 180, contrast: 1.8, D100: 220, darkErosion: 0.8, sidewall: 90, scum: 0.5, developers: ['SU8_DEV'], cal: { developer: 'SU8_DEV', timeS: 60, tempC: 21 } },
  MAN2400: { type: 'negative', dose: 120, contrast: 2.1, D100: 140, darkErosion: 1.2, sidewall: 90, scum: 1,   developers: ['MAD525'], cal: { developer: 'MAD525', timeS: 60, tempC: 21 } },
  // AZ nLOF 2020: negative i-line resist for lift-off (cross-linked by a 110 °C post-exposure bake,
  // developed in 2.38 % TMAH, e.g. AZ 726 MIF). Teaching values like the others, in mJ/cm² as written
  // by a maskless aligner; the 10855 SQUID process wrote 300 and called it a deliberate overdose.
  NLOF2020: { type: 'negative', dose: 300, contrast: 3, D100: 200, darkErosion: 1, sidewall: 90, scum: 1, developers: ['TMAH238', 'MF319'], cal: { developer: 'TMAH238', timeS: 60, tempC: 21 } },
};
// Fab Studio's two levels. LEARNING: the studio's generic teaching resists and developers (the presets
// above). ADVANCED: the resist library's resists and their curves (each with the conditions it was
// measured at); a development or film away from a curve's conditions is moved by the library's model.
// Film properties the library does not hold, per resist: dark erosion (nm/min) and scum (nm).
const LIB_FILM = { PMMA50K: { darkErosion: 1, scum: 2 }, ARP617: { darkErosion: 1, scum: 1 }, CSAR: { darkErosion: 0.1, scum: 1 }, ZEP: { darkErosion: 0.3, scum: 1 }, PMMA: { darkErosion: 0.5, scum: 2 }, HSQ: { darkErosion: 0.1, scum: 0.5 }, MEDUSA: { darkErosion: 0.1, scum: 0.5 }, MREBL: { darkErosion: 0.3, scum: 0.5 }, ARN7520: { darkErosion: 0.5, scum: 0.5 } };
export const FAB_LEVELS = { learning: 'Learning', advanced: 'Advanced' };
// The e-beam resists of the resist library (core/resists/builtin.js): the library's reference curve
// and development, so Fab Studio, Analysis and the Resists tab agree. `lib` ties a preset to the
// library's model, which the develop step uses to move the curve to another development.
function fromLibrary(id, { darkErosion, scum } = LIB_FILM[id]) {
  const r = BUILTIN_RESISTS.find((x) => x.id === id), ref = r.model.ref, sig = (v) => +v.toPrecision(3);
  const clear = ref.D100 * (1 + 0.27 * (ref.round ?? 0.5));
  return { type: r.tone, dose: sig(1.15 * clear), contrast: +ref.gamma.toFixed(2), D100: sig(ref.D100), soft: +(ref.round ?? 0.5).toFixed(2), darkErosion, sidewall: 90, scum,
    developers: [...new Set([ref.developer, ...(r.window?.developers || []), ...Object.keys(r.model.developers || {})])], cal: { developer: ref.developer, timeS: ref.timeS, tempC: ref.tempC }, lib: id, thicknessNm: ref.thicknessNm, calKV: ref.kV };
}
// dark erosion (nm/min, unexposed film in the developer; > 0: the spin form reads 0 as its default)
// and scum (nm): DTU/Allresist for CSAR (≈ 0.1 nm/min in AR 600-546), small elsewhere
// the studio's own resists (Learning); then the library's (Advanced) — CSAR and PMMA exist in both, as
// different presets: the studio's teaching values, and the library's DTU-anchored curves
export const LEARNING_RESISTS = Object.keys(RESIST_PRESETS);
export const LIBRARY_PRESETS = Object.fromEntries(BUILTIN_RESISTS.map((r) => [r.id, fromLibrary(r.id)]));
for (const [k, p] of Object.entries(LIBRARY_PRESETS)) if (!RESIST_PRESETS[k]) RESIST_PRESETS[k] = p;   // ZEP, HSQ, MREBL, ARN7520
// the preset a resist on the sample answers to: its library entry when the spin step chose one
export const presetOf = (name, lib) => (lib && LIBRARY_PRESETS[lib]) || RESIST_PRESETS[name];
export const RESIST_LABELS = { PMMA: 'PMMA (positive)', PMMA50K: 'PMMA 50K, low MW (positive; bilayer bottom)', CSAR: 'CSAR 62 (positive)', ZEP: 'ZEP 520A (positive)', HSQ: 'HSQ (negative)', MREBL: 'mr-EBL 6000 (negative)', ARN7520: 'AR-N 7520 New (negative)', MEDUSA: 'MEDUSA 82 (negative)', S1813: 'S1813 (UV, positive)', AZ5214E: 'AZ5214E (UV, image reversal)', SU8: 'SU-8 (UV, negative)', MAN2400: 'ma-N 2400 (UV, negative)', NLOF2020: 'AZ nLOF 2020 (UV, negative, lift-off)', custom: 'Custom…' };
export const DEVELOPERS = { MIBK_IPA: 'MIBK:IPA 1:3', IPA: 'IPA stop / rinse', MF319: 'MF-319 / AZ MIF', AZ400K: 'AZ 400K (diluted)', SU8_DEV: 'PGMEA (SU-8 developer)', MAD525: 'ma-D 525' };
export const STUDIO_DEVELOPERS = { ...DEVELOPERS };
// and the resist library's developers (the studio's own names win)
for (const [k, v] of Object.entries(DEV_NAMES)) if (!(k in DEVELOPERS)) DEVELOPERS[k] = v;

export const DEPOSIT_MATERIALS = { AU: 'Au — gold', CR: 'Cr — chromium', AL: 'Al — aluminium', SIO2: 'SiO₂', POLYSI: 'Poly-Si', SI3N4: 'Si₃N₄', HFO2: 'HfO₂ — ALD high-k', TIO2: 'TiO₂ — ALD high-k', TI: 'Ti — titanium (adhesion layer)', AL2O3: 'Al₂O₃ — ALD alumina' };
export const DEPOSIT_METHODS = { directional: 'Directional (evaporation)', conformal: 'Conformal (sputtering / CVD)', ald: 'ALD (conformal, seals every face)' };
export const ETCH_MATERIALS = { SIO2: 'SiO₂', SI: 'Si', POLYSI: 'Poly-Si', SI3N4: 'Si₃N₄', HFO2: 'HfO₂', TIO2: 'TiO₂', AL2O3: 'Al₂O₃', AU: 'Au', CR: 'Cr', TI: 'Ti', AL: 'Al' };
// What each etch target is etched with in practice. The engine's RIE and wet etches are generic (a
// depth, a selectivity to resist, one material attacked); these notes say what chemistry a real
// process would use and what it would also attack, which the engine does not model.
export const ETCH_NOTES = {
  rie: {
    SIO2: 'CHF₃/CF₄ (+Ar) RIE: SiO₂ ≈ 20–50 nm/min, selectivity to PMMA ≈ 1–3, to ZEP/CSAR ≈ 2–5.',
    SI: 'SF₆/O₂ or HBr/Cl₂ RIE; cryogenic SF₆/O₂ or Bosch for deep, vertical walls.',
    POLYSI: 'HBr/Cl₂ or SF₆-based RIE; HBr stops well on thin SiO₂.',
    SI3N4: 'CHF₃/O₂ or CF₄/O₂ RIE: ≈ 30–60 nm/min.',
    HFO2: 'Cl₂/BCl₃ (+Ar) ICP: slow (≈ 1–10 nm/min; HfCl₄ is barely volatile) and mostly physical, so selectivity to resist is ≈ 0.5–2. Fluorine plasmas leave HfF₄ and stop. A metal or SiO₂ hard mask is common.',
    TIO2: 'Cl₂/BCl₃ or SF₆/CHF₃ (+Ar) RIE/ICP: ≈ 10–50 nm/min, selectivity to resist ≈ 1–3.',
    AU: 'Ar ion milling (Au has no volatile compounds at room temperature): redeposition on the walls.',
    CR: 'Cl₂/O₂ RIE (volatile CrO₂Cl₂), or wet Cr etchant.',
    AL: 'Cl₂/BCl₃ RIE; rinse at once afterwards (Cl residue corrodes Al).',
    AL2O3: 'BCl₃/Cl₂ (+Ar) ICP: slow (≈ 5–30 nm/min) and largely physical; fluorine plasmas leave AlF₃ and stop — Al₂O₃ is a common hard mask and etch stop for fluorine RIE. A 1–3 nm native or tunnel oxide is removed before contacting by Ar ion milling in the evaporator.',
    TI: 'Cl₂- or fluorine-based RIE (TiCl₄ and TiF₄ are volatile).',
  },
  wet: {
    SIO2: 'BHF (7:1): ≈ 70–100 nm/min on thermal oxide, faster on deposited oxide.',
    SI: 'Isotropic Si etch: HNA (HF/HNO₃/CH₃COOH) or XeF₂ vapour.',
    POLYSI: 'HNA, or TMAH/KOH (anisotropic, see KOH).',
    SI3N4: 'Hot H₃PO₄ (≈ 160 °C): ≈ 4–5 nm/min, very selective to SiO₂.',
    HFO2: 'Dilute HF (1–5 %): as-deposited (amorphous) ALD HfO₂ ≈ 1–5 nm/min; once annealed and crystallised it is nearly HF-proof. HF attacks any SiO₂ it reaches much faster — the engine does not model that.',
    TIO2: 'Dilute HF (fast), or hot H₂SO₄ / SC-1 (NH₄OH + H₂O₂, slow). Amorphous ALD TiO₂ etches much faster than crystallised (anatase) film. HF also attacks SiO₂ — not modelled.',
    AU: 'KI/I₂ gold etchant.',
    CR: 'Ceric ammonium nitrate Cr etchant.',
    AL: 'H₃PO₄-based Al etchant (≈ 40 °C), or TMAH / AZ MIF developer — which is how a thin Al charge-dissipation layer on an e-beam resist is removed before development.',
    AL2O3: 'Dilute HF, hot H₃PO₄, or TMAH / KOH (amorphous ALD Al₂O₃ dissolves in TMAH developers at ≈ 1–5 nm/min — mind it when developing on top of an ALD film). HF also attacks SiO₂ — not modelled.',
    TI: 'Dilute HF (fast) or H₂O₂/NH₄OH; HF also attacks SiO₂ — not modelled.',
  },
};
export const TRANSFER_MATERIALS = { GRAPHENE: 'Graphene', MOS2: 'MoS₂', HBN_GRAPHENE_HBN: 'hBN / graphene / hBN stack' };
export const TRANSFER_FORMS = { flake: 'Flake', film: 'Continuous film' };
