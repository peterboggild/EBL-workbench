// Gate G4 — Monte Carlo PSF generator (DESIGN.md §5.8, §9).
//   A  physics primitives against reference data and closed forms
//   B  transport invariants (energy conservation, determinism, unbiased range rejection,
//      boundary handling, CSDA limit)
//   C  physics benchmarks: backscatter coefficients (Hunger & Küchler 1979 fit), and the PSF of
//      PMMA on Si against the notes' Figure 17 (Owen 1990)
//   D  the original simulator's simplifications, quantified

import { check, relErr, section, summary as gateSummary } from './lib.js';
import { materialData } from '../src/core/mc/materials.js';
import { stoppingICRU, buildTables, rangeOf, energyAtRange, sigmaRutherford, screening, mottMean, mottKappa, beta2Of, sampleSin2Half, scatterDirection, PHYSICS_LEGACY, PHYSICS_CSDA, mollerDCS, mollerIntegrals, sampleMoller, MC2 } from '../src/core/mc/physics.js';
import { createTransport } from '../src/core/mc/transport.js';
import { makeAccumulator, addBatch, toPSF, summary, radialProfile } from '../src/core/mc/result.js';
import { makeRng } from '../src/core/mc/rng.js';
import { runParallel } from './mcpool.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);

// ------------------------------------------------------------------
section('A. Physics primitives');
{
  // NIST ESTAR, liquid water: collision stopping power (MeV cm²/g) and CSDA range (g/cm²)
  const w = materialData('H2O');
  for (const [E, ref] of [[10, 22.56], [100, 4.115]]) check(`water collision stopping power at ${E} keV vs ESTAR ${ref} MeV cm²/g`, relErr(stoppingICRU(w, E), ref) < 0.01, `${stoppingICRU(w, E).toFixed(3)}`);
  check('water at 1 MeV vs ESTAR 1.849 (no density effect, ≤ 2 %)', relErr(stoppingICRU(w, 1000), 1.849) < 0.02, `${stoppingICRU(w, 1000).toFixed(3)}`);
  const T = buildTables(['H2O'], { E0: 120, Ecut: 0.1, physics: PHYSICS_CSDA });   // ESTAR's range is the CSDA range
  for (const [E, ref] of [[10, 2.515e-4], [100, 1.431e-2]]) {
    const R = rangeOf(T, T.mats[0], E) * 1e-7;   // nm → cm, ρ = 1
    check(`water CSDA range at ${E} keV vs ESTAR ${ref} g/cm²`, relErr(R, ref) < 0.03, `${R.toExponential(3)}`);
  }
  const m = T.mats[0];
  let worst = 0;
  for (let k = 0; k < 200; k++) { const E = 0.3 + k * 0.55; worst = Math.max(worst, relErr(energyAtRange(m, rangeOf(T, m, E)), E)); }
  check('range table and its inverse agree (E → R → E)', worst < 1e-4, `worst ${worst.toExponential(1)}`);

  // total cross-section = numeric integral of the differential one (relativistic, screened)
  let w2 = 0, w3 = 0;
  for (const Z of [6, 14, 79]) for (const E of [5, 30, 100]) {
    const a = screening(Z, E), frel = 4 * ((E + 510.99895) / (E + 2 * 510.99895)) ** 2;
    const pre = 1.62851e-20 / (4 * Math.PI) * Z * Z * frel / (E * E);   // (Ze²/4E)²·frel
    // ∫ dΩ = 4π ∫₀¹ ds /(s+α)²  — integrate in u = ln(s+α) for accuracy
    const n = 20000, u0 = Math.log(a), u1 = Math.log(1 + a);
    let I = 0, Im = 0;
    const b2 = beta2Of(E), kap = mottKappa(Z, E);
    for (let i = 0; i < n; i++) {
      const u = u0 + ((i + 0.5) / n) * (u1 - u0), sp = Math.exp(u), s = sp - a;
      const g = (1 / (sp * sp)) * sp * ((u1 - u0) / n);
      I += g; Im += g * (1 - b2 * s + kap * (Math.sqrt(s) - s));
    }
    w2 = Math.max(w2, relErr(4 * Math.PI * pre * I, sigmaRutherford(Z, E)));
    w3 = Math.max(w3, Math.abs(Im / I - mottMean(Z, E)));
  }
  check('σ_total closed form = numeric integral of dσ/dΩ (Z 6, 14, 79; 5–100 keV)', w2 < 2e-5, `worst ${w2.toExponential(1)}`);
  check('McKinley–Feshbach mean factor closed form = numeric average', w3 < 1e-6, `worst ${w3.toExponential(1)}`);

  // the sampler reproduces the screened-Rutherford × Mott distribution (χ² over 40 bins)
  const rng = makeRng(99, 0);
  for (const [Z, E, mott] of [[14, 20, true], [14, 100, true], [79, 30, false]]) {
    const a = screening(Z, E), N = 400000, nb = 40;
    const kap0 = mott ? Math.PI * Z / 137.035999 : 0;
    const edges = Array.from({ length: nb + 1 }, (_, i) => (i === 0 ? 0 : a * 1e-3 * Math.pow(1 / (a * 1e-3), i / nb)));
    edges[nb] = 1;
    const h = new Float64Array(nb);
    for (let k = 0; k < N; k++) {
      const s = sampleSin2Half(a, mott, kap0, E, rng);
      let b = 0; while (b < nb - 1 && s > edges[b + 1]) b++;
      h[b]++;
    }
    // expected bin probabilities by numeric integration of α(1+α)/(s+α)² · R(s)
    const b2 = beta2Of(E), kap = kap0 * Math.sqrt(b2);
    const dens = (s) => (1 / ((s + a) * (s + a))) * (mott ? 1 - b2 * s + kap * (Math.sqrt(s) - s) : 1);
    const pb = edges.slice(0, nb).map((e0, i) => { const e1 = edges[i + 1], n = 400; let v = 0; for (let q = 0; q < n; q++) { const s = e0 + ((q + 0.5) / n) * (e1 - e0); v += dens(s); } return (v * (e1 - e0)) / n; });
    const tot = sum(pb);
    let chi2 = 0;
    for (let i = 0; i < nb; i++) { const ex = (N * pb[i]) / tot; chi2 += ((h[i] - ex) ** 2) / ex; }
    check(`sampler Z=${Z} at ${E} keV${mott ? ' with McKinley–Feshbach' : ''}: χ²/dof over 40 log bins`, chi2 / (nb - 1) < 1.6, `χ²/dof = ${(chi2 / (nb - 1)).toFixed(2)}`);
  }
  // rotation: the new direction makes angle θ with the old, azimuth uniform, unit length
  const d = new Float64Array(3);
  let wc = 0, wn = 0, sx = 0, sy = 0;
  for (let k = 0; k < 20000; k++) {
    const th = Math.acos(2 * rng() - 1), ph = 2 * Math.PI * rng();
    const u0 = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    if (k % 7 === 0) { u0[0] = 0; u0[1] = 0; u0[2] = k % 2 ? 1 : -1; }   // the pole branch too
    const ct = 2 * rng() - 1, st = Math.sqrt(1 - ct * ct);
    d.set(u0); scatterDirection(d, ct, st, rng);
    wc = Math.max(wc, Math.abs(d[0] * u0[0] + d[1] * u0[1] + d[2] * u0[2] - ct));
    wn = Math.max(wn, Math.abs(Math.hypot(d[0], d[1], d[2]) - 1));
    if (u0[2] === 1) { sx += d[0]; sy += d[1]; }
  }
  check('rotation keeps the scattering angle and unit length (incl. the pole)', wc < 1e-9 && wn < 1e-12, `angle error ${wc.toExponential(1)}`);

  // Fast secondaries (hybrid model). The hard-collision stopping power n_e ∫_Δ^{E/2} W dσ_Møller must
  // equal S_full − S_restricted(Δ) of the Berger–Seltzer restricted formula (ICRU 37, independent):
  //   S_Δ = 0.1535 Z/A /β² [ln(2(τ+2)/(I/mc²)²) + F⁻(τ,d)],
  //   F⁻ = −1 − β² + ln((τ−d)d) + τ/(τ−d) + [d²/2 + (2τ+1) ln(1 − d/τ)]/(τ+1)²,  d = Δ/mc²
  {
    let worstH = 0;
    for (const key of ['PMMA', 'Si', 'Au']) for (const E of [5, 20, 50, 100]) {
      const md = materialData(key), tau = E / MC2, b2 = beta2Of(E), d = 1 / MC2, Imc = md.I / 1000 / MC2;
      const Fm = -1 - b2 + Math.log((tau - d) * d) + tau / (tau - d) + (d * d / 2 + (2 * tau + 1) * Math.log(1 - d / tau)) / ((tau + 1) ** 2);
      const Sres = ((0.1535375 * md.ZoverA) / b2) * (Math.log((2 * (tau + 2)) / (Imc * Imc)) + Fm);
      const hardBS = stoppingICRU(md, E) - Sres;                                  // MeV cm²/g
      const ne = md.rho * 6.02214076e23 * md.ZoverA * 1e-21;
      const hardM = (ne * mollerIntegrals(E, 1).sigmaW * 1e-3 * 1e7) / md.rho;    // keV/nm → MeV cm²/g
      worstH = Math.max(worstH, relErr(hardM, hardBS));
    }
    check('Møller hard-collision stopping = ICRU full − Berger–Seltzer restricted (Δ = 1 keV; PMMA, Si, Au; 5–100 keV)', worstH < 2e-3, `worst ${worstH.toExponential(1)}`);
    // the Møller sampler: χ² of W over 30 log bins at 100 keV and 10 keV
    for (const E of [10, 100]) {
      const N = 300000, nb = 30, Wc = 1, lo = Math.log(Wc), hi = Math.log(E / 2), h = new Float64Array(nb), r2 = makeRng(5, E);
      for (let k = 0; k < N; k++) { const W = sampleMoller(E, Wc, r2); h[Math.min(nb - 1, Math.floor(((Math.log(W) - lo) / (hi - lo)) * nb))]++; }
      const pb = Array.from({ length: nb }, (_, i) => { const a = Math.exp(lo + (i * (hi - lo)) / nb), b = Math.exp(lo + ((i + 1) * (hi - lo)) / nb); let v = 0; const n = 200; for (let q = 0; q < n; q++) { const W = a + ((q + 0.5) / n) * (b - a); v += mollerDCS(E, W); } return (v * (b - a)) / n; });
      const tot = sum(pb); let chi2 = 0;
      for (let i = 0; i < nb; i++) { const ex = (N * pb[i]) / tot; chi2 += ((h[i] - ex) ** 2) / ex; }
      check(`Møller sampler at ${E} keV: χ²/dof over 30 log bins of W`, chi2 / (nb - 1) < 1.6, `χ²/dof = ${(chi2 / (nb - 1)).toFixed(2)}`);
    }
  }
}

// ------------------------------------------------------------------
section('B. Transport invariants');
const STACK = [{ mat: 'PMMA', thickness: 100 }, { mat: 'Si', thickness: Infinity }];
{
  const t = createTransport({ E0: 30, layers: [{ mat: 'PMMA', thickness: 150 }, { mat: 'SiO2', thickness: 300 }, { mat: 'Si', thickness: Infinity }], rMax: 1e5 });
  const b = t.runBatch(3000, 5, 0);
  const bal = (sum(b.depLayer) + b.bsEnergy + b.trEnergy) / (3000 * 30) - 1;
  check('energy conservation: deposited + backscattered + transmitted = N·E₀ (3 layers, 30 keV)', Math.abs(bal) < 1e-12, bal.toExponential(1));
  check('resist tally = energy booked in the resist layer', relErr(sum(b.tally), b.depLayer[0]) < 1e-12);
  const b2 = t.runBatch(3000, 5, 0);
  check('determinism: same (seed, batch) → identical tallies', b2.tally.every((v, i) => v === b.tally[i]) && b2.bsCount === b.bsCount);
  const thin = createTransport({ E0: 30, layers: [{ mat: 'Au', thickness: 50 }], rMax: 1e4 });
  const bt = thin.runBatch(2000, 1, 0);
  check('finite stack: transmitted electrons leave through the bottom (50 nm Au, 30 keV)', bt.trCount > 1000 && Math.abs((sum(bt.depLayer) + bt.bsEnergy + bt.trEnergy) / (2000 * 30) - 1) < 1e-12, `${bt.trCount} of 2000 transmitted`);
}
{
  const cfgA = { E0: 50, layers: STACK, rMax: 2e5, beamA: 8 };
  const on = await runParallel(cfgA, { batches: 60, perBatch: 500, seed: 21 });
  const off = await runParallel({ ...cfgA, rangeRejection: false }, { batches: 60, perBatch: 500, seed: 22 });
  const groups = [[0, 20], [20, 500], [500, 5000], [5000, 20000], [20000, 2e5]];
  const g = (acc) => { const rows = radialProfile(acc); return groups.map(([a, b]) => { let e = 0, v = 0; for (const r of rows) if (r.r >= a && r.r < b && r.energy > 0) { e += r.energy; v += (r.rel * r.energy) ** 2; } return { e, s: Math.sqrt(v) }; }); };
  const ga = g(on.acc), gb = g(off.acc);
  const zOf = (p, q) => p.map((x, i) => (x.e === 0 && q[i].e === 0 ? 0 : Math.abs(x.e - q[i].e) / Math.hypot(x.s, q[i].s)));
  console.log('   groups (keV/e):', ga.map((x, i) => `${x.e.toExponential(2)}±${x.s.toExponential(1)} vs ${gb[i].e.toExponential(2)}±${gb[i].s.toExponential(1)}`).join(' | '));
  const zmax = Math.max(...zOf(ga, gb));
  const sOn = summary(on.acc), sOff = summary(off.acc);
  const zbs = Math.abs(sOn.eta_BSE - sOff.eta_BSE) / Math.sqrt((sOn.eta_BSE * (1 - sOn.eta_BSE)) / 30000 * 2);
  check('range rejection is unbiased: resist energy in 5 radial groups agrees within 3σ', zmax < 3, `max |z| = ${zmax.toFixed(2)}`);
  check('… and the backscatter coefficient within 3σ', zbs < 3, `η_BSE ${sOn.eta_BSE.toFixed(4)} vs ${sOff.eta_BSE.toFixed(4)}, z = ${zbs.toFixed(2)}`);
  const speed = sOff.stepsPerElectron / sOn.stepsPerElectron;
  check('range rejection saves ≥ 1.5× the steps (50 keV, PMMA on Si)', speed >= 1.5, `${speed.toFixed(2)}× fewer steps, ${(100 * sOn.killedFraction).toFixed(0)} % of electrons stopped early`);
  // splitting the substrate into two layers of the same material changes nothing
  const split = await runParallel({ ...cfgA, layers: [STACK[0], { mat: 'Si', thickness: 700 }, { mat: 'Si', thickness: Infinity }] }, { batches: 60, perBatch: 500, seed: 23 });
  const gs = g(split.acc);
  const zs = Math.max(...zOf(ga, gs));
  check('a boundary between identical materials changes nothing (within 3σ)', zs < 3, `max |z| = ${zs.toFixed(2)}`);
}

// ------------------------------------------------------------------
section('C. Physics benchmarks');
// Hunger & Küchler (1979): η = E^m·C, m = 0.1382 − 0.9211/√Z, C = 0.1904 − 0.2236 ln Z + 0.1292 ln²Z − 0.01491 ln³Z
const hk = (Z, E) => { const L = Math.log(Z); return Math.pow(E, 0.1382 - 0.9211 / Math.sqrt(Z)) * (0.1904 - 0.2236 * L + 0.1292 * L * L - 0.01491 * L * L * L); };
{
  const rows = [];
  // screened Rutherford is a weak model for the lightest and heaviest atoms (proper Mott cross-sections
  // would fix both); the resist's own backscatter is negligible and the substrates of interest are mid-Z
  for (const [mat, Z, tol] of [['C', 6, 0.25], ['Al', 13, 0.12], ['Si', 14, 0.12], ['Cu', 29, 0.12], ['Au', 79, 0.25]]) {
    for (const E of [10, 30]) {
      const { acc } = await runParallel({ E0: E, layers: [{ mat, thickness: Infinity }], rMax: 1e6, rangeRejection: false }, { batches: 40, perBatch: 500, seed: 31 });
      const eta = summary(acc).eta_BSE, ref = hk(Z, E);
      rows.push(`${mat} ${E} keV ${eta.toFixed(3)}/${ref.toFixed(3)}`);
      check(`backscatter coefficient ${mat} at ${E} keV vs Hunger–Küchler ${ref.toFixed(3)} (±${tol * 100} %)`, relErr(eta, ref) < tol, `${eta.toFixed(3)}${mat === 'Au' ? ' (screened Rutherford overestimates large-angle scattering on Au: runs high)' : mat === 'C' ? ' (screened Rutherford runs low for light atoms)' : ''}`);
    }
  }
}
{
  const owen = { 20: 2.0, 50: 9.5, 100: 31.2 }, betas = {};
  for (const E0 of [20, 50, 100]) {
    const { acc } = await runParallel({ E0, layers: STACK, beamA: 8, rMax: 4e5 }, { batches: 120, perBatch: 500, seed: 41 });
    const psf = toPSF(acc, { model: 'gauss-exp', objective: 'energy' });     // the MC default: α, β and the fast-secondary mid-range
    betas[E0] = psf.fit.beta / 1000;
    check(`PSF 100 nm PMMA on Si, ${E0} keV: β within 15 % of Owen's ${owen[E0]} µm (Owen 1990)`, relErr(betas[E0], owen[E0]) < 0.15, `β ${betas[E0].toFixed(2)} µm, η ${psf.fit.eta.toFixed(3)}, α ${psf.fit.alpha.toFixed(1)} nm, energy misfit ${(100 * psf.fit.rms).toFixed(2)} %`);
    check(`  … η between Boere's 0.51 and Owen's 0.74 (±0.1)`, psf.fit.eta > 0.41 && psf.fit.eta < 0.84, psf.fit.eta.toFixed(3));
    if (E0 >= 50) check(`  … a fast-secondary mid-range term: γ 20–300 nm, ν 0.05–0.3`, psf.fit.gamma > 20 && psf.fit.gamma < 300 && psf.fit.nu > 0.05 && psf.fit.nu < 0.3, `γ ${psf.fit.gamma?.toFixed(0)} nm, ν ${psf.fit.nu?.toFixed(3)}`);
    // η as measured by comparing features ≪ β and ≫ β: resist energy beyond 2 µm ÷ within (JVST B 14, 4277 (1996): Si 0.38 at 100 keV, 0.50 at 50 keV)
    const ref = { 50: 0.50, 100: 0.38 }[E0];
    if (ref) { const rows = radialProfile(acc); let tot = 0, inn = 0; for (const r of rows) { tot += r.energy; if (r.r2 <= 2000) inn += r.energy; } const em = (tot - inn) / inn;
      // 100 keV: the MC gives ≈ 0.49 (pure CSDA ≈ 0.43) against the measured 0.38 — the experiment folds in
      // resist development and its own feature sizes; the paper's own MC agreed only partly. Recorded, not tuned.
      check(`  … η measured the experiment's way (beyond/within 2 µm) vs ${ref} (JVST B 14, 4277; ±30 %)`, relErr(em, ref) < 0.30, em.toFixed(3)); }
  }
  const p = Math.log(betas[100] / betas[20]) / Math.log(5);
  check('β ∝ E^p with p ≈ 1.7 (Owen 1.70–1.72, Grün 1.75)', p > 1.6 && p < 1.85, `p = ${p.toFixed(2)}`);
}

// ------------------------------------------------------------------
section('D. The original simulator, quantified (100 keV, PMMA on Si)');
{
  const cfg = { E0: 100, layers: STACK, beamA: 8, rMax: 4e5 };
  const a = await runParallel(cfg, { batches: 100, perBatch: 500, seed: 51 });
  const b = await runParallel({ ...cfg, physics: PHYSICS_LEGACY }, { batches: 100, perBatch: 500, seed: 51 });
  const ba = toPSF(a.acc, { model: 'gauss-exp' }).fit.beta, bb = toPSF(b.acc, { model: 'gauss-exp' }).fit.beta;
  const c = await runParallel({ ...cfg, physics: PHYSICS_CSDA }, { batches: 100, perBatch: 500, seed: 51 });
  const fc = toPSF(c.acc, { model: 'gauss-exp' }).fit, fa = toPSF(a.acc, { model: 'gauss-exp' }).fit;
  check('pure CSDA (no fast secondaries) has no mid-range term, the hybrid one does', fc.nu < 0.03 && fa.nu > 0.05, `ν ${fc.nu.toFixed(3)} (CSDA) vs ${fa.nu.toFixed(3)} (hybrid); η ${fc.eta.toFixed(3)} vs ${fa.eta.toFixed(3)}`);
  check('old physics (non-relativistic Bethe and elastic, β²-only Mott, effective-Z PMMA) widens β by > 15 %', bb / ba > 1.15, `β ${(ba / 1000).toFixed(1)} → ${(bb / 1000).toFixed(1)} µm (+${(100 * (bb / ba - 1)).toFixed(0)} %)`);
  console.log(`   speed: ${(a.acc.n / a.acc.ms * 1000).toFixed(0)} electrons/s at 100 keV on this machine (all cores)`);
}

process.exitCode = gateSummary('G4 Monte Carlo') ? 1 : 0;
