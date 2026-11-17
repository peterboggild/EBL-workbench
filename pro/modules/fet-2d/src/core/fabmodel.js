// From a recipe and the device it made to the hidden parameters of one chip.
//
// The student does not set doping, hysteresis or mobility: they follow from how the device was
// made, and no two chips from the same recipe come out quite the same. analyseFab() reads the
// recipe for what matters (what the graphene sits on and is covered by, how many resist coats it
// saw, whether the contact areas were cleaned before the metal went down, which metal touches the
// graphene) and gives central values with the reason for each. sampleChip() draws one chip from
// them with a seeded spread.
//
// The numbers are typical literature values for exfoliated or CVD graphene devices, not a
// calibration of any one lab's process; the UI says so.
//
// Three cases (fab.kind, fab.sub): graphene on a dielectric, graphene between hBN (sub 'encapsulated'),
// and MoS₂ (kind 'tmd'), a semiconductor where nearly everything differs: n-type donors instead of p-type
// adsorbate doping, a threshold and a subthreshold swing instead of a Dirac point, mobilities of 10–100
// instead of 10³–10⁵ cm²/Vs, Schottky contacts that dominate, and O₂ plasma that harms instead of cleans.

import { M, MAT_NAMES } from './ebw.js';
import { createRng } from './rng.js';

export const E = 1.602176634e-19, HBAR = 1.054571817e-34, H_PLANCK = 6.62607015e-34;
export const G0_4 = (4 * E * E) / H_PLANCK;        // 4e²/h ≈ 1.549e-4 S (1 / 6.45 kΩ)

// per contact metal (the metal that touches the graphene): specific contact resistivity (Ω·µm²) of a
// clean top contact, doping of the graphene under it (10¹² cm⁻², + = holes) and the edge-contact
// resistance (Ω·µm)
const CONTACT = {
  [M.CR]: { rhoC: 200, pUnder: 1.0, rhoEdge: 250, name: 'Cr' },
  [M.AU]: { rhoC: 500, pUnder: 3.0, rhoEdge: 400, name: 'Au' },
  [M.AL]: { rhoC: 1500, pUnder: -2.5, rhoEdge: 1500, name: 'Al' },
  [M.METAL]: { rhoC: 500, pUnder: 3.0, rhoEdge: 400, name: 'metal' },
};

// what the recipe did after the channel material went down: resist coats, and whether the contact areas
// saw an O₂ plasma between develop and the first metal
function processHistory(recipe, re) {
  const steps = recipe.steps || [];
  const i0 = steps.findIndex((st) => st.type === 'transfer_2d' && re.test(String(st.params?.material || '')));
  const coats = []; let lastDevelop = -1, descumSince = false, cleanContacts = null;
  (i0 >= 0 ? steps.slice(i0 + 1) : []).forEach((st, k) => {
    if (st.type === 'spinresist') coats.push(st.params?.resist || 'resist');
    if (st.type === 'develop') { lastDevelop = k; descumSince = false; }
    if (st.type === 'descum') descumSince = true;
    if (st.type === 'deposit' && /^(CR|AU|AL|METAL)$/.test(String(st.params?.material || '')) && cleanContacts === null && lastDevelop >= 0) cleanContacts = descumSince;
  });
  return { coats, cleanContacts };
}

// MoS₂ contacts at the reference density n_ref = 5·10¹² cm⁻²: specific contact resistivity (Ω·µm²) and
// the contact resistance it gives per width on a monolayer on oxide (kΩ·µm), for the reasons text.
// The Fermi level is pinned near the conduction band whatever the metal, so the work function matters
// less than expected; what matters is how the metal bonds. Au gives a clean van der Waals-like
// interface; Cr and Ti react with the sulphur; Al oxidises at the interface.
const TMD_CONTACT = {
  [M.AU]: { rhoC: 500, rcw: '≈ 5', name: 'Au', why: 'Au does not react with MoS₂: a clean interface and the lowest barrier of the common metals' },
  [M.CR]: { rhoC: 5000, rcw: '≈ 20', name: 'Cr', why: 'Cr reacts with the sulphur and damages the top layer: a higher barrier than Au directly on MoS₂' },
  [M.AL]: { rhoC: 50000, rcw: '≈ 60', name: 'Al', why: 'Al oxidises at the interface (AlOx): a tunnel barrier on top of the Schottky barrier' },
  [M.METAL]: { rhoC: 5000, rcw: '≈ 20', name: 'metal', why: 'a reactive metal on MoS₂' },
};
export const TMD_NREF = 5e16;   // m⁻² (5·10¹² cm⁻²)

function analyseTmd(recipe, dev) {
  const reasons = [], { coats, cleanContacts } = processHistory(recipe, /MOS2/);
  const below = dev.belowMain, above = dev.aboveMain, belowName = MAT_NAMES[below] || 'the substrate';
  const onHBN = below === M.HBN, underHBN = above === M.HBN, HIGHK = new Set([M.HFO2, M.TIO2]);
  const sub = onHBN && underHBN ? 'encapsulated' : onHBN ? 'hBN' : HIGHK.has(below) ? 'highk' : 'SiO2';
  const exposedCoats = underHBN ? 0 : coats.length;
  const mono = dev.chLayers === 1;

  // --- bands: a monolayer has its conduction-band minimum at K (2 valleys, m* ≈ 0.45 m₀) and a direct gap;
  //     from a few layers on the minimum is at Q (6 valleys, m* ≈ 0.55 m₀) and the gap is indirect
  const gv = mono ? 2 : 6, mEff = mono ? 0.45 : 0.55, eg = mono ? 1.8 : dev.chLayers <= 3 ? 1.5 : 1.3;
  const dos = gv * mEff * 4.177e18;   // m⁻² eV⁻¹: g_s·g_v·m*/(2πħ²)
  reasons.push({ key: 'bands', text: mono ? 'monolayer MoS₂: direct gap ≈ 1.8 eV at K, 2 valleys, m* ≈ 0.45 m₀' : `${dev.chLayers}-layer MoS₂: indirect gap ≈ ${eg} eV, conduction-band minimum at Q (6 valleys, m* ≈ 0.55 m₀)` });

  // --- mobility at room temperature, Matthiessen over charged impurities, the MoS₂'s own phonons, the
  //     remote phonons of the dielectrics, and short-range defects (sulphur vacancies)
  let muImp = { SiO2: 25, highk: 40, hBN: 60, encapsulated: 120 }[sub];
  reasons.push({ key: 'muImp', text: { SiO2: `charged impurities at the ${belowName} surface: the usual limit of MoS₂ on oxide, μ_imp of a few tens of cm²/Vs`, highk: `charged impurities: the high-κ ${belowName} screens them (dielectric screening), which helps a semiconductor with heavy carriers more than it helps graphene`, hBN: 'charged impurities: hBN is clean, the open top collects adsorbates', encapsulated: 'charged impurities: sealed between hBN, few remain' }[sub] });
  if (!mono) { muImp *= 2.5; reasons.push({ key: 'muImp', text: 'few-layer MoS₂: the carriers sit further from the interfaces and the layers screen: μ_imp × 2.5' }); }
  if (exposedCoats) { const f = Math.pow(0.8, exposedCoats); muImp *= f; reasons.push({ key: 'muImp', text: `${exposedCoats} resist coat${exposedCoats > 1 ? 's' : ''} (${coats.join(', ')}) on the bare MoS₂ leave residue: μ_imp × ${f.toFixed(2)}` }); }
  const muPh = mono ? 200 : 250;
  reasons.push({ key: 'muPh', text: `MoS₂'s own phonons (acoustic and optical) limit the mobility to ≈ ${muPh} cm²/Vs at room temperature (theory: 130–410 for a monolayer)` });
  const SPP = { [M.SIO2]: 400, [M.SI3N4]: 400, [M.HFO2]: 150, [M.TIO2]: 100 };
  let invSpp = 0; const sppFrom = [];
  for (const m of [below, above]) if (SPP[m]) { invSpp += 1 / SPP[m]; sppFrom.push(`${MAT_NAMES[m]} ≈ ${SPP[m]}`); }
  const muSpp = invSpp ? 1 / invSpp : Infinity;
  reasons.push({ key: 'muSpp', text: sppFrom.length ? `remote phonons of the dielectric (${sppFrom.join(', ')} cm²/Vs): the soft phonons of high-κ oxides scatter more than SiO₂'s, which takes back part of what their screening gives` : 'remote phonons: hBN\'s phonons are too high in energy to matter at room temperature' });
  const muSr = sub === 'encapsulated' || sub === 'hBN' ? 250 : 150;
  reasons.push({ key: 'muSr', text: `short-range defects: sulphur vacancies (typically 10¹³ cm⁻² in exfoliated MoS₂), μ_sr ≈ ${muSr} cm²/Vs` });

  // --- donors (10¹² cm⁻²): MoS₂ is n-type as made
  let nD = { SiO2: 2.0, highk: 5.0, hBN: 1.0, encapsulated: 0.5 }[sub];
  reasons.push({ key: 'nD', text: { SiO2: 'n-type as made: sulphur vacancies and positive charge at the SiO₂ surface give about 2·10¹² electrons per cm², so the transistor is on at V_g = 0 (threshold at negative V_g)', highk: `ALD ${belowName} n-dopes MoS₂ strongly (oxygen vacancies and fixed positive charge in the oxide): a threshold far on the negative side`, hBN: 'on hBN: only the MoS₂\'s own donors (sulphur vacancies)', encapsulated: 'between hBN: only the MoS₂\'s own donors; threshold near 0 V' }[sub] });
  if (!underHBN) { nD -= 0.5; reasons.push({ key: 'nD', text: 'open to air: adsorbed O₂ and water take electrons from MoS₂ (the opposite of what they do to graphene\'s Dirac point, where they add holes): −0.5·10¹² cm⁻²' }); }

  // --- interface traps (10¹² cm⁻² eV⁻¹): they set the subthreshold swing
  let dit = { SiO2: 3.0, highk: 2.0, hBN: 0.5, encapsulated: 0.2 }[sub];
  reasons.push({ key: 'dit', text: { SiO2: 'interface traps at MoS₂/SiO₂ (dangling bonds of the oxide, band-tail states from the vacancies): D_it ≈ 3·10¹² cm⁻²eV⁻¹', highk: `interface traps at MoS₂/${belowName}: D_it ≈ 2·10¹² cm⁻²eV⁻¹; with the large capacitance of a thin high-κ gate the swing can still approach 60 mV per decade`, hBN: 'hBN has no dangling bonds: few interface traps, mostly the MoS₂\'s own band tail', encapsulated: 'between hBN: very few interface traps' }[sub] });
  if (exposedCoats) { dit += 0.5 * exposedCoats; reasons.push({ key: 'dit', text: `resist residue adds traps: +${(0.5 * exposedCoats).toFixed(1)}·10¹² cm⁻²eV⁻¹` }); }

  // --- slow traps: hysteresis
  let alpha = { SiO2: 0.25, highk: 0.3, hBN: 0.05, encapsulated: 0.01 }[sub];
  reasons.push({ key: 'alpha', text: { SiO2: 'water and oxygen on the MoS₂ and traps in the SiO₂ capture electrons over seconds to minutes: MoS₂ on oxide in air is known for its large hysteresis', highk: `border traps in ${belowName}: strong hysteresis`, hBN: 'few traps in hBN, but the open top still gives hysteresis', encapsulated: 'sealed between hBN: almost no hysteresis' }[sub] });
  if (exposedCoats) { alpha *= 1 + 0.25 * exposedCoats; reasons.push({ key: 'alpha', text: 'residue holds water: hysteresis × ' + (1 + 0.25 * exposedCoats).toFixed(2) }); }

  // --- contacts: Schottky barriers
  const touching = dev.electrodes.filter((e) => e.touches);
  const cm = touching.length ? touching[0].contactMetal : M.CR;
  const C = TMD_CONTACT[cm] || TMD_CONTACT[M.CR];
  let rhoC = C.rhoC;
  reasons.push({ key: 'rhoC', text: `${MAT_NAMES[cm] || C.name} touches the MoS₂: a Schottky contact, ρc ≈ ${C.rhoC} Ω·µm² at 5·10¹² cm⁻² (R_c·W ${C.rcw} kΩ·µm on a monolayer), rising as the gate empties the MoS₂ under the metal. ${C.why}` });
  if (!mono) { rhoC *= 0.4; reasons.push({ key: 'rhoC', text: 'few-layer MoS₂: a smaller gap and a thinner barrier, ρc × 0.4' }); }
  if (cleanContacts === true) { const f = mono ? 3 : 1.5; rhoC *= f; reasons.push({ key: 'rhoC', text: `O₂ plasma on the opened contact areas before the metal: it oxidises MoS₂ to MoO₃ — ${mono ? 'a monolayer has no layer to spare' : 'the top layer is lost'}. What cleans a graphene contact harms this one: ρc × ${f}` }); }
  else if (cleanContacts === false) { rhoC *= 1.5; reasons.push({ key: 'rhoC', text: 'no plasma between develop and metal: right for MoS₂ (O₂ plasma would oxidise it), at the price of some resist scum under the contacts, ρc × 1.5' }); }
  const anyEdge = touching.some((e) => e.contactUm2 === 0 && e.edgeUm > 0);
  if (anyEdge) reasons.push({ key: 'rhoC', text: 'edge contacts to MoS₂ inject through a line only one layer high: much more resistive than edge contacts to graphene (≈ 30 kΩ·µm)' });

  return {
    kind: 'tmd', sub, nCoats: coats.length, exposedCoats, cleanContacts, contactMetal: cm,
    central: {
      muImp, muPh, muSpp, muSr, nD12: nD, dit12: dit, dos, gv, mEff, eg, layers: dev.chLayers, alpha, tauFast: 4, tauSlow: 120, fastShare: 0.6,
      rhoC, rhoEdge: 30000, inhomRel: sub === 'SiO2' || sub === 'highk' ? 0.12 : 0.05, inhomCorrNm: 250, noiseRel: 0.002,
    },
    reasons,
  };
}

export function analyseFab(recipe, dev) {
  if (dev.kind === 'tmd') return analyseTmd(recipe, dev);
  const steps = recipe.steps || [];
  const reasons = [];
  const iGr = steps.findIndex((st) => st.type === 'transfer_2d' && /GRAPHENE/.test(String(st.params?.material || '')));
  const after = iGr >= 0 ? steps.slice(iGr + 1) : [];
  // resist coats on the graphene, and whether each metal deposition was preceded by an O₂ descum
  const coats = []; let lastDevelop = -1, descumSince = false, cleanContacts = null;
  after.forEach((st, k) => {
    if (st.type === 'spinresist') coats.push(st.params?.resist || 'resist');
    if (st.type === 'develop') { lastDevelop = k; descumSince = false; }
    if (st.type === 'descum') descumSince = true;
    if (st.type === 'deposit' && /^(CR|AU|AL|METAL)$/.test(String(st.params?.material || '')) && cleanContacts === null && lastDevelop >= 0) cleanContacts = descumSince;
  });
  const nCoats = coats.length;
  const below = dev.belowMain, above = dev.aboveMain;
  const onHBN = below === M.HBN, underHBN = above === M.HBN;
  const HIGHK = new Set([M.HFO2, M.TIO2]);
  const sub = onHBN && underHBN ? 'encapsulated' : onHBN ? 'hBN' : HIGHK.has(below) ? 'highk' : 'SiO2';
  const belowName = MAT_NAMES[below] || 'the substrate';
  const exposedCoats = underHBN ? 0 : nCoats;

  // --- mobility by Matthiessen's rule: scattering rates add. Density-independent mobility terms
  //     (charged impurities, corrugation, remote surface phonons of the dielectric) add as 1/μ; the
  //     graphene's own acoustic (LA) phonons and short-range defects give a resistivity that does not
  //     depend on the density, so they add as ρ (quoted as μ at n = 10¹² cm⁻² for comparison).
  let muImp = { SiO2: 8000, highk: 6000, hBN: 25000, encapsulated: 150000 }[sub];
  reasons.push({ key: 'muImp', text: { SiO2: `charged impurities at the ${belowName} surface and in the oxide: the usual limit on oxide, μ_imp ≈ 10³–10⁴ cm²/Vs`, highk: `charged impurities: ALD ${belowName} carries more fixed charge than thermal SiO₂, partly offset by its stronger screening (uncertain)`, hBN: 'charged impurities: hBN is clean, but the open top collects adsorbates', encapsulated: 'charged impurities: sealed between hBN, only a few remain' }[sub] });
  if (exposedCoats) { const f = Math.pow(0.7, exposedCoats); muImp *= f; reasons.push({ key: 'muImp', text: `${exposedCoats} resist coat${exposedCoats > 1 ? 's' : ''} (${coats.join(', ')}) on the bare graphene leave charged polymer residue: μ_imp × ${f.toFixed(2)}` }); }
  const flat = sub === 'hBN' || sub === 'encapsulated';
  const muCorr = flat ? 5e5 : 50000;
  reasons.push({ key: 'muCorr', text: flat ? 'corrugation: atomically flat hBN, negligible' : `corrugation: the graphene follows the roughness of the amorphous ${belowName} (≈ 0.3–0.5 nm rms), μ_corr ≈ 5·10⁴ cm²/Vs` });
  // remote (surface optical) phonons of the polar dielectrics touching the graphene, one term per side
  const SPP = { [M.SIO2]: 40000, [M.SI3N4]: 40000, [M.HFO2]: 40000, [M.TIO2]: 40000 };
  let invSpp = 0; const sppFrom = [];
  for (const m of [below, above]) if (SPP[m]) { invSpp += 1 / SPP[m]; sppFrom.push(MAT_NAMES[m]); }
  const muSpp = invSpp ? 1 / invSpp : Infinity;
  reasons.push({ key: 'muSpp', text: sppFrom.length ? `surface phonons of ${sppFrom.join(' and ')}: ≈ 4·10⁴ cm²/Vs at room temperature (SiO₂: Chen et al. 2008; HfO₂ and TiO₂ set to the same value: their remote-phonon scattering is not well known, and theory expects it to be stronger)` : "surface phonons: hBN's polar phonons are high in energy and barely excited at room temperature, negligible" });
  const muLA = 130000;
  reasons.push({ key: 'muLA', text: 'longitudinal acoustic phonons of the graphene itself: a resistivity of ≈ 50 Ω, independent of density (μ_LA ≈ 1.3·10⁵ cm²/Vs at 10¹² cm⁻²)' });
  const rhoShort = sub === 'encapsulated' ? 5 : sub === 'hBN' ? 10 : 30;
  reasons.push({ key: 'rhoShort', text: `short-range defects (vacancies, adsorbed atoms): ≈ ${rhoShort} Ω` });
  // the size limit: with these mobilities, is the mean free path l = (ħ/e)·μ·√(πn) near the channel width?
  const lcNm = dev.widthNm || 0;
  const muRef = 1 / (1 / muImp + 1 / muCorr + 1 / muSpp + 1 / muLA), mfpNm = (HBAR / E) * muRef * 1e-4 * Math.sqrt(Math.PI * 1e16) * 1e9;
  if (lcNm > 0) reasons.push({ key: 'lc', text: mfpNm > 0.15 * lcNm ? `size limit: the mean free path (≈ ${mfpNm.toFixed(0)} nm at 10¹² cm⁻²) is comparable to the channel width (${lcNm.toFixed(0)} nm), so carriers also scatter at the edges: ρ_size = h/(2e²·k_F·W) is added. The device is partly ballistic` : `size limit: the mean free path (≈ ${mfpNm.toFixed(0)} nm at 10¹² cm⁻²) is far below the channel width (${lcNm.toFixed(0)} nm): transport is diffusive, edge scattering negligible` });

  // --- residual doping (10¹² cm⁻², + = p-type)
  let nImp = { SiO2: 1.2, highk: 0.8, hBN: 0.35, encapsulated: 0.08 }[sub];
  reasons.push({ key: 'nImp', text: { SiO2: 'SiO₂ in air: adsorbed water and oxygen and charged oxide sites p-dope graphene by about 10¹² cm⁻²', highk: `ALD ${belowName}: fixed oxide charge and adsorbates; the sign varies between processes (here p-type, as most often reported)`, hBN: 'hBN substrate: less substrate doping, but the top is open to air', encapsulated: 'encapsulated: almost undoped, the Dirac point near 0 V' }[sub] });
  if (exposedCoats) { nImp += 0.6 * exposedCoats; reasons.push({ key: 'nImp', text: `PMMA-type residue p-dopes: +${(0.6 * exposedCoats).toFixed(1)}·10¹² cm⁻²` }); }

  // --- gate hysteresis: fraction of the gate charge captured by slow traps
  let alpha = { SiO2: 0.2, highk: 0.3, hBN: 0.03, encapsulated: 0.006 }[sub];
  reasons.push({ key: 'alpha', text: { SiO2: 'water on SiO₂ and oxide traps exchange charge with the graphene over seconds: strong hysteresis', highk: `${belowName} has many border traps (charge trapping is a known problem of high-k gates): strong hysteresis`, hBN: 'hBN has few traps, but water on the open top still gives some hysteresis', encapsulated: 'sealed between hBN: almost no hysteresis' }[sub] });
  if (exposedCoats) { alpha *= 1 + 0.25 * exposedCoats; reasons.push({ key: 'alpha', text: 'residue holds water: hysteresis × ' + (1 + 0.25 * exposedCoats).toFixed(2) }); }

  // --- contacts
  const touching = dev.electrodes.filter((e) => e.touches);
  const cm = touching.length ? touching[0].contactMetal : M.CR;
  const C = CONTACT[cm] || CONTACT[M.CR];
  let rhoC = C.rhoC, rhoEdge = C.rhoEdge;
  reasons.push({ key: 'rhoC', text: `${MAT_NAMES[cm] || C.name} touches the graphene: clean top contact ≈ ${C.rhoC} Ω·µm²` });
  if (cleanContacts === false) { rhoC *= 2; reasons.push({ key: 'rhoC', text: 'no O₂ descum between develop and metal: resist scum under the contacts, ρc × 2' }); }
  else if (cleanContacts === true) reasons.push({ key: 'rhoC', text: 'O₂ descum before the metal: clean contact areas' });

  // edge contacts (a stack etched through): the metal touches a line of carbon atoms, and its doping
  // stays within ≈ 20 nm of that edge instead of spreading under and beside a top contact
  const edgeOnly = touching.length > 0 && touching.every((e) => e.contactUm2 === 0 && e.edgeUm > 0);
  if (edgeOnly) reasons.push({ key: 'rhoC', text: `edge contacts: the metal meets the graphene along a line (ρ_edge ≈ ${C.rhoEdge} Ω·µm), and dopes only the first ≈ 20 nm` });
  return {
    kind: 'graphene', sub, nCoats, exposedCoats, cleanContacts, contactMetal: cm,
    central: {
      lcNm, muImp, muCorr, muSpp, muLA, rhoShort, nImp12: nImp, alpha, tauFast: 4, tauSlow: 120, fastShare: 0.65,
      sigmaMinG0: 1.0, rhoC, rhoEdge, pUnder12: edgeOnly ? 0.5 * Math.sign(C.pUnder) : C.pUnder, etaUnder: 0.08, lambdaNm: edgeOnly ? 20 : 60,
      inhomRel: sub === 'SiO2' || sub === 'highk' ? 0.12 : 0.05, inhomCorrNm: 250, ebdVnm: 0.95, noiseRel: 0.002,
    },
    reasons,
  };
}

export const N_REF = 1e16;   // 10¹² cm⁻²: where density-independent resistivities are quoted as mobilities
export const N_THERMAL_300 = (Math.PI / 6) * ((0.025852 * E) / (HBAR * 1.0e6)) ** 2;   // m⁻²: (π/6)(kT/ħv_F)² at 300 K

// one chip: central values × a seeded spread, and its contacts. opts.pBad: the chance that a contact came
// out bad (0 = every contact as the recipe makes it); opts.nElec: the number of electrodes.
export function sampleChip(fab, seed, opts = {}) {
  const chip = sampleChipCore(fab, seed);
  chip.contactQ = drawContacts(seed, opts.nElec || 0, opts.pBad || 0);
  return chip;
}
// Bad contacts happen: resist left under the metal, a film that did not wet, a lift-off that tore the
// metal at the step. Per electrode, the factor on its contact conductance: 1 = as the recipe makes it;
// "poor" 5–100 times more resistive; "very poor" 300–10⁴ times; 0 = no contact at all. Of the bad ones
// about half are poor, a third very poor, the rest open. Its own random stream, so that switching bad
// contacts on or off leaves the rest of the chip as it was.
export function drawContacts(seed, nElec, pBad) {
  const r = createRng('contacts:' + seed), out = [];
  for (let e = 0; e < nElec; e++) {
    const u = r.uniform(), v = r.uniform(), w = r.uniform();
    out.push(u >= pBad ? 1 : v < 0.15 ? 0 : v < 0.45 ? 10 ** -(2.5 + 1.5 * w) : 10 ** -(0.7 + 1.3 * w));
  }
  return out;
}
export const contactGrade = (q) => (q === 1 || q == null ? 'good' : q === 0 ? 'open' : q < 10 ** -2.4 ? 'very poor' : 'poor');
// All in SI from here on.
function sampleChipCore(fab, seed) {
  const r = createRng('chip:' + seed), c = fab.central;
  if (fab.kind === 'tmd') {
    const parts = { imp: c.muImp * r.spread(0.3), ph: c.muPh * r.spread(0.1), spp: c.muSpp * r.spread(0.15), sr: c.muSr * r.spread(0.25) };
    const muCm2 = 1 / (1 / parts.imp + 1 / parts.ph + 1 / parts.spp + 1 / parts.sr);
    const nD = (c.nD12 + 0.5 * r.gauss()) * 1e16;       // donors; a spread of ±0.5·10¹² cm⁻² between chips
    return {
      seed, kind: 'tmd',
      mu: muCm2 * 1e-4, muCm2, muParts: parts, muEffRef: muCm2,
      nImp: -nD, nD,                                      // in the gate balance donors count as negative "p-doping"
      dos: c.dos, dit: c.dit12 * 1e16 * r.spread(0.3), gv: c.gv, mEff: c.mEff, eg: c.eg, layers: c.layers,
      n0: 0, sigFloor: 1e-12,                             // S/□: the off state, far below what the instruments resolve
      alpha: c.alpha * r.spread(0.3), tauFast: c.tauFast * r.spread(0.3), tauSlow: c.tauSlow * r.spread(0.3), fastShare: Math.min(0.9, Math.max(0.3, c.fastShare + 0.1 * r.gauss())),
      rhoC: c.rhoC * 1e-12 * r.spread(0.4), rhoEdge: c.rhoEdge * 1e-6 * r.spread(0.4), nRefC: TMD_NREF,
      inhomRel: c.inhomRel, inhomCorr: c.inhomCorrNm * 1e-9,
      inhomSeed: Math.floor(r.uniform() * 2 ** 31),
      ebdScale: r.spread(0.08),
      noiseRel: c.noiseRel,
      noiseSeed: Math.floor(r.uniform() * 2 ** 31),
    };
  }
  const muImpCm2 = c.muImp * r.spread(0.3), muCorrCm2 = c.muCorr * r.spread(0.2), muSppCm2 = c.muSpp * r.spread(0.1), muLACm2 = c.muLA * r.spread(0.1);
  // Matthiessen: the density-independent mobilities combine as 1/μ = Σ 1/μᵢ …
  const muC = 1e-4 / (1 / muImpCm2 + 1 / muCorrCm2 + 1 / muSppCm2);
  // … and the density-independent resistivities add: LA phonons and short-range defects
  const rhoLA = 1 / (E * N_REF * muLACm2 * 1e-4), rhoShort = c.rhoShort * r.spread(0.3);
  const rhoS = rhoLA + rhoShort;
  // doping "almost always positive": lognormal for the doped cases, a small symmetric spread when encapsulated
  const nImp12 = fab.sub === 'encapsulated' ? c.nImp12 + 0.12 * r.gauss() : c.nImp12 * r.spread(0.3);
  const sigmaMin = G0_4 * c.sigmaMinG0 * r.spread(0.12);
  // the carrier density that remains at the Dirac point, n_eff(0) = √(n₀² + n_th²), chosen so that
  // σ(n = 0) = σ_min:  1 / (e μ n_eff) + ρ_s + ρ_size(n_eff) = 1 / σ_min  (monotonic: bisection in log n).
  // n_th are the thermally excited carriers (≈ 8·10¹⁰ cm⁻² at 300 K). Where the puddles needed for σ_min
  // would be fewer than n_th (clean graphene between hBN), there are no puddles to speak of, n₀ = 0, and
  // the Dirac point conducts better than σ_min: it is set by temperature.
  const lc = (c.lcNm || 0) * 1e-9, nth = N_THERMAL_300;
  const rhoSize = (ne) => (lc > 0 ? H_PLANCK / (2 * E * E * Math.sqrt(Math.PI * ne) * lc) : 0);
  let lo = 1e11, hi = 1e18;
  for (let k = 0; k < 60; k++) { const m = Math.sqrt(lo * hi); if (1 / (E * muC * m) + rhoS + rhoSize(m) > 1 / sigmaMin) lo = m; else hi = m; }
  const need = Math.sqrt(lo * hi), n0 = need > nth ? Math.sqrt(need * need - nth * nth) : 0;
  const ne0 = Math.hypot(n0, nth), sigmaDirac = 1 / (1 / (E * muC * ne0) + rhoS + rhoSize(ne0));
  const neRef = Math.hypot(N_REF, ne0), sig1 = 1 / (1 / (E * muC * neRef) + rhoS + rhoSize(neRef));
  return {
    seed, kind: 'graphene', lc, rhoSizeRef: rhoSize(neRef), nth, sigmaDirac,
    mu: muC, muCm2: muC * 1e4,
    muParts: { imp: muImpCm2, corr: muCorrCm2, spp: muSppCm2, la: muLACm2 },
    rhoLA, rhoShort,
    muEffRef: (sig1 / (E * N_REF)) * 1e4,   // σ / (e n) at 10¹² cm⁻², cm²/Vs
    nImp: nImp12 * 1e16,
    sigmaMin, n0, rhoS,
    alpha: c.alpha * r.spread(0.3), tauFast: c.tauFast * r.spread(0.3), tauSlow: c.tauSlow * r.spread(0.3), fastShare: Math.min(0.9, Math.max(0.3, c.fastShare + 0.1 * r.gauss())),
    rhoC: c.rhoC * 1e-12 * r.spread(0.35),     // Ω·m²
    rhoEdge: c.rhoEdge * 1e-6 * r.spread(0.35),  // Ω·m
    pUnder: c.pUnder12 * 1e16 * r.spread(0.2),
    etaUnder: c.etaUnder,
    lambda: c.lambdaNm * 1e-9 * r.spread(0.2),
    inhomRel: c.inhomRel, inhomCorr: c.inhomCorrNm * 1e-9,
    inhomSeed: Math.floor(r.uniform() * 2 ** 31),
    ebdScale: r.spread(0.08),                  // this chip's dielectric strength relative to the nominal
    noiseRel: c.noiseRel,
    noiseSeed: Math.floor(r.uniform() * 2 ** 31),
  };
}
