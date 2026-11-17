// The channel of a back-gated FET, cell by cell: graphene (chip.kind 'graphene') or MoS₂ (chip.kind 'tmd').
//
// ---- graphene
// Carrier density (electrons +, holes −) from the charge balance between the gate and the sheet,
// with the quantum capacitance of the Dirac cone (the Fermi level itself costs voltage):
//     C·V_g / e  =  n + n_imp + n_t + (C / e²)·E_F(n),      E_F(n) = sgn(n)·ħv_F·√(π|n|)
// n_imp: residual (impurity) doping, + for p-type, which puts the Dirac point at V_D = e·n_imp / C > 0.
// n_t:   charge held in slow traps (water, oxide sites). It follows the gate with a delay — the
//        cause of the hysteresis between forward and backward sweeps (charge transfer: the
//        backward sweep finds its Dirac point at a higher gate voltage than the forward one).
// Conductivity: the standard self-consistent-Boltzmann form with electron–hole puddles,
//     σ = 1 / ( 1 / (e·μ·n_eff) + ρ_s ),      n_eff = √(n² + n₀² + n_th²)
// n₀ (puddles) is set so that σ at the Dirac point is σ_min ≈ 4e²/h; ρ_s is short-range scattering.
// n_th = (π/6)·(kT/ħv_F)² ≈ 8·10¹⁰ cm⁻² at 300 K: the electrons and holes that temperature alone excites
// at the Dirac point. On oxide the puddles are larger and n_th changes nothing; in clean graphene between
// hBN the puddles are smaller than n_th, and the conductivity at the Dirac point is then thermal, above
// σ_min (a peak resistivity of 1–2 kΩ at room temperature instead of 6.5 kΩ).
// Under a top contact the metal pins the doping (gate efficiency η ≪ 1); next to a contact that
// doping fades into the channel over a length λ.
// Clean graphene (between hBN) has a mean free path of a micrometre: in a channel of width W the carriers
// then scatter at the edges. The diffusive form is kept, with the size limit added as one more
// resistivity (Matthiessen, mean free path → W):   ρ_size = h / (2e²·k_F·W),   k_F = √(π·n_eff).
//
// ---- MoS₂ (and other TMD semiconductors): n-type, electrons only, room temperature
// A parabolic conduction band has a constant 2D density of states g = g_s·g_v·m*/(2πħ²), so
//     n = g·kT·ln(1 + exp(ψ/kT)),        ψ = E_F − E_c
// (non-degenerate below the band edge: n ∝ exp(ψ/kT), the subthreshold region). Charge balance:
//     C·V_g / e  =  n(ψ) − n_D + n_t + (C/e + D_it)·ψ
// n_D: donors (sulphur vacancies, charge in the dielectric) — they put the threshold at negative V_g;
// D_it: interface traps per area and eV, which take charge as ψ moves and so stretch the subthreshold
//       region:  SS = ln10·(kT/e)·(1 + e·D_it/C)  per decade (60 mV only for D_it = 0).
// Hole conduction is left out: the contacts are barriers for holes (the Fermi level is pinned near the
// conduction band), so no p-branch is seen with ordinary metals. Holes only enter the charge balance, where
// they keep E_F from leaving the gap at very negative gate voltages.
// Conductivity: σ = e·n·μ, μ by Matthiessen's rule (fabmodel.js); n is the free (band) density.
// Contacts are Schottky barriers that thin as the MoS₂ under the metal fills with electrons: the contact
// conductance is taken ∝ n (ρ_c = ρ_c,ref·n_ref/n), so the contacts switch off with the channel.

import { E, HBAR, H_PLANCK } from './fabmodel.js';

export const VF = 1.0e6;   // Fermi velocity, m/s
const HVF = HBAR * VF;     // J·m

export function fermiEnergy(n) { return Math.sign(n) * HVF * Math.sqrt(Math.PI * Math.abs(n)); }   // J
export function fermiEnergyEV(n) { return fermiEnergy(n) / E; }

// n from the "gate-side" density q = C·Vg/e − n_imp − n_t − δn, solving n + k·sgn(n)·√|n| = q exactly
export function densityFromQ(q, C) {
  const k = (C / (E * E)) * HVF * Math.sqrt(Math.PI);
  const a = Math.abs(q), u = (-k + Math.sqrt(k * k + 4 * a)) / 2;
  return Math.sign(q) * u * u;
}

export function sheetConductivity(n, chip) {
  if (chip.kind === 'tmd') return Math.max(chip.sigFloor, E * n * chip.mu);
  const ne = Math.sqrt(n * n + chip.n0 * chip.n0 + (chip.nth || 0) ** 2), sd = E * chip.mu * ne;
  return 1 / (1 / sd + chip.rhoS + sizeResistivity(ne, chip.lc));
}
// the size limit of graphene's mean free path (Ω); lc: the channel width (m), 0 = none
export function sizeResistivity(ne, lc) { return lc > 0 ? H_PLANCK / (2 * E * E * Math.sqrt(Math.PI * ne) * lc) : 0; }

// ---- MoS₂
export const KT_EV = 0.025852;   // kT at 300 K, eV
// ψ = E_F − E_c (eV) and the free electron density n (m⁻²) from the gate-side density
// q = C·V_g/e + n_D − n_t − δn (m⁻²):
//     g·kT·ln(1 + e^{ψ/kT}) − g·kT·ln(1 + e^{(−E_g−ψ)/kT}) + (C/e + D_it)·ψ = q
// The second term is the holes that gather at the valence-band edge when the gate is driven far
// negative: they hold the Fermi level there (it cannot leave the gap), but carry no current here, the
// contacts being barriers for holes. The left side rises monotonically with ψ: Newton inside a bracket.
export function tmdState(q, C, chip) {
  const N2D = chip.dos * KT_EV, A = (C / E + chip.dit) * KT_EV, xg = (chip.eg ?? 1.8) / KT_EV;
  const f = (x) => (x > 40 ? x : Math.log1p(Math.exp(x)));          // ln(1 + e^x)
  const sg = (x) => 1 / (1 + Math.exp(-x));
  const F = (x) => N2D * (f(x) - f(-xg - x)) + A * x - q;
  // a bracket: F(lo) < 0 < F(hi)
  let lo = -xg - 5, hi = 5;
  while (F(lo) > 0) lo -= Math.max(5, -q / N2D);
  while (F(hi) < 0) hi += Math.max(5, q / N2D);
  let x = q > 0 ? Math.min(hi, q / N2D) : Math.max(lo, q / A);
  for (let it = 0; it < 60; it++) {
    const Fx = F(x);
    if (Fx > 0) hi = x; else lo = x;
    let xn = x - Fx / (N2D * (sg(x) + sg(-xg - x)) + A);
    if (!(xn > lo && xn < hi)) xn = 0.5 * (lo + hi);
    if (Math.abs(xn - x) < 1e-10) { x = xn; break; }
    x = xn;
  }
  return { psi: x * KT_EV, n: N2D * f(x) };
}

// trap state: two populations relaxing toward α·C·Vg/e
export function newTraps() { return { fast: 0, slow: 0 }; }
export function advanceTraps(tr, chip, C, Vg, dt) {
  const target = (chip.alpha * C * Vg) / E;
  const tf = target * chip.fastShare, ts = target * (1 - chip.fastShare);
  tr.fast = tf + (tr.fast - tf) * Math.exp(-dt / chip.tauFast);
  tr.slow = ts + (tr.slow - ts) * Math.exp(-dt / chip.tauSlow);
  return tr;
}
export const trapDensity = (tr) => tr.fast + tr.slow;

// a smooth random field of unit variance on the device grid (long-range doping inhomogeneity)
export function inhomogeneityField(dev, chip) {
  const W = dev.W, D = dev.D, N = W * D, f = new Float32Array(N);
  let s = chip.inhomSeed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
  for (let i = 0; i < N; i++) f[i] = rnd();
  // separable box blur, three passes ≈ Gaussian of the correlation length
  const r = Math.max(1, Math.round(chip.inhomCorr / (dev.h * 1e-9) / 2));
  const tmp = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let z = 0; z < D; z++) { let acc = 0, cnt = 0; const row = z * W;
      for (let x = -r; x < W + r; x++) {
        if (x + r < W && x + r >= 0) { acc += f[row + x + r]; cnt++; }
        if (x - r - 1 >= 0 && x - r - 1 < W) { acc -= f[row + x - r - 1]; cnt--; }
        if (x >= 0 && x < W) tmp[row + x] = acc / Math.max(1, cnt);
      } }
    for (let x = 0; x < W; x++) { let acc = 0, cnt = 0;
      for (let z = -r; z < D + r; z++) {
        if (z + r < D && z + r >= 0) { acc += tmp[(z + r) * W + x]; cnt++; }
        if (z - r - 1 >= 0 && z - r - 1 < D) { acc -= tmp[(z - r - 1) * W + x]; cnt--; }
        if (z >= 0 && z < D) f[z * W + x] = acc / Math.max(1, cnt);
      } }
  }
  let m = 0, v = 0, k = 0;
  for (let i = 0; i < N; i++) if (dev.gr[i]) { m += f[i]; k++; }
  m /= Math.max(1, k);
  for (let i = 0; i < N; i++) if (dev.gr[i]) v += (f[i] - m) ** 2;
  const sd = Math.sqrt(v / Math.max(1, k)) || 1;
  for (let i = 0; i < N; i++) f[i] = dev.gr[i] ? (f[i] - m) / sd : 0;
  return f;
}

// the whole sheet at one gate voltage. Returns per-cell n (m⁻²) and σ (S/□), and the channel's
// representative n and E_F (no puddles, away from the contacts) for the band diagram.
export function sheetState(dev, chip, field, Vg, nTrap, out) {
  const N = dev.N, n = out?.n || new Float32Array(N), sig = out?.sig || new Float32Array(N);
  const Cm = dev.capMedian;
  if (chip.kind === 'tmd') {
    // MoS₂: the same everywhere, also under the metal (which only adds the contact to it)
    const amp = chip.inhomRel * Math.abs(chip.nImp);
    for (let c = 0; c < N; c++) {
      if (!dev.gr[c]) { n[c] = 0; sig[c] = 0; continue; }
      const C = dev.capF[c] || Cm;
      const nc = tmdState((C * Vg) / E - chip.nImp - nTrap * (C / Cm) - amp * field[c], C, chip).n;
      n[c] = nc; sig[c] = sheetConductivity(nc, chip);
    }
    const ch = tmdState((Cm * Vg) / E - chip.nImp - nTrap, Cm, chip);
    const nFloor = chip.sigFloor / (E * chip.mu);
    return { n, sig, nCh: ch.n, EFch: ch.psi, ePuddle: 0, contactScale: Math.min(4, Math.max(ch.n, nFloor) / chip.nRefC) };
  }
  const amp = chip.inhomRel * Math.max(chip.nImp, chip.n0);
  for (let c = 0; c < N; c++) {
    if (!dev.gr[c]) { n[c] = 0; sig[c] = 0; continue; }
    const C = dev.capF[c] || Cm;
    let nc;
    if (dev.topContact[c]) nc = -chip.pUnder + chip.etaUnder * (C * Vg) / E;
    else {
      const q = (C * Vg) / E - chip.nImp - nTrap * (C / Cm) - amp * field[c];
      nc = densityFromQ(q, C);
      const d = dev.distNm[c];
      if (Number.isFinite(d)) {
        const w = Math.exp(-(d * 1e-9) / chip.lambda);
        if (w > 1e-4) nc = nc * (1 - w) + w * (-chip.pUnder + chip.etaUnder * (C * Vg) / E);
      }
    }
    n[c] = nc; sig[c] = sheetConductivity(nc, chip);
  }
  const qCh = (Cm * Vg) / E - chip.nImp - nTrap;
  const nCh = densityFromQ(qCh, Cm);
  return { n, sig, nCh, EFch: fermiEnergyEV(nCh), ePuddle: fermiEnergyEV(chip.n0), contactScale: 1 };
}

// graphene: the gate voltage at which the channel would be neutral (the Dirac point); MoS₂: the gate
// voltage at which the gate charge balances the donors (close to the threshold voltage) — both for the
// current trap charge
export function diracVoltage(dev, chip, nTrap) { return (E * (chip.nImp + nTrap)) / dev.capMedian; }
// the channel's carrier density and Fermi level at a gate voltage, without puddles or inhomogeneity
// (EF: graphene from the Dirac point, MoS₂ from the conduction-band edge; eV)
export function channelState(dev, chip, Vg, nTrap, { ideal = false } = {}) {
  const C = dev.capMedian, q = (C * Vg) / E - (ideal ? 0 : chip.nImp + nTrap);
  if (chip.kind === 'tmd') { const t = tmdState(q, C, ideal ? { ...chip, dit: 0 } : chip); return { n: t.n, EF: t.psi }; }
  const n = densityFromQ(q, C); return { n, EF: fermiEnergyEV(n) };
}
