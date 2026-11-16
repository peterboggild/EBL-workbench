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

export function analyseFab(recipe, dev) {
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

  return {
    sub, nCoats, exposedCoats, cleanContacts, contactMetal: cm,
    central: {
      muImp, muCorr, muSpp, muLA, rhoShort, nImp12: nImp, alpha, tauFast: 4, tauSlow: 120, fastShare: 0.65,
      sigmaMinG0: 1.0, rhoC, rhoEdge, pUnder12: C.pUnder, etaUnder: 0.08, lambdaNm: 60,
      inhomRel: sub === 'SiO2' || sub === 'highk' ? 0.12 : 0.05, inhomCorrNm: 250, ebdVnm: 0.95, noiseRel: 0.002,
    },
    reasons,
  };
}

export const N_REF = 1e16;   // 10¹² cm⁻²: where density-independent resistivities are quoted as mobilities

// one chip: central values × a seeded spread. All in SI from here on.
export function sampleChip(fab, seed) {
  const r = createRng('chip:' + seed), c = fab.central;
  const muImpCm2 = c.muImp * r.spread(0.3), muCorrCm2 = c.muCorr * r.spread(0.2), muSppCm2 = c.muSpp * r.spread(0.1), muLACm2 = c.muLA * r.spread(0.1);
  // Matthiessen: the density-independent mobilities combine as 1/μ = Σ 1/μᵢ …
  const muC = 1e-4 / (1 / muImpCm2 + 1 / muCorrCm2 + 1 / muSppCm2);
  // … and the density-independent resistivities add: LA phonons and short-range defects
  const rhoLA = 1 / (E * N_REF * muLACm2 * 1e-4), rhoShort = c.rhoShort * r.spread(0.3);
  const rhoS = rhoLA + rhoShort;
  // doping "almost always positive": lognormal for the doped cases, a small symmetric spread when encapsulated
  const nImp12 = fab.sub === 'encapsulated' ? c.nImp12 + 0.12 * r.gauss() : c.nImp12 * r.spread(0.3);
  const sigmaMin = G0_4 * c.sigmaMinG0 * r.spread(0.12);
  // puddle density chosen so that σ(n = 0) = σ_min:  1 / (e μ n₀) + ρ_s = 1 / σ_min
  const n0 = 1 / (E * muC * Math.max(1e-9, 1 / sigmaMin - rhoS));
  const sig1 = 1 / (1 / (E * muC * Math.hypot(N_REF, n0)) + rhoS);
  return {
    seed,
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
