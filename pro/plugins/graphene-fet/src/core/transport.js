// Graphene in a back-gated FET, cell by cell.
//
// Carrier density (electrons +, holes −) from the charge balance between the gate and the sheet,
// with the quantum capacitance of the Dirac cone (the Fermi level itself costs voltage):
//     C·V_g / e  =  n + n_imp + n_t + (C / e²)·E_F(n),      E_F(n) = sgn(n)·ħv_F·√(π|n|)
// n_imp: residual (impurity) doping, + for p-type, which puts the Dirac point at V_D = e·n_imp / C > 0.
// n_t:   charge held in slow traps (water, oxide sites). It follows the gate with a delay — the
//        cause of the hysteresis between forward and backward sweeps (charge transfer: the
//        backward sweep finds its Dirac point at a higher gate voltage than the forward one).
// Conductivity: the standard self-consistent-Boltzmann form with electron–hole puddles,
//     σ = 1 / ( 1 / (e·μ·√(n² + n₀²)) + ρ_s )
// n₀ is set so that σ at the Dirac point is σ_min ≈ 4e²/h; ρ_s is short-range scattering.
// Under a top contact the metal pins the doping (gate efficiency η ≪ 1); next to a contact that
// doping fades into the channel over a length λ.

import { E, HBAR } from './fabmodel.js';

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
  const sd = E * chip.mu * Math.sqrt(n * n + chip.n0 * chip.n0);
  return 1 / (1 / sd + chip.rhoS);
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
  const amp = chip.inhomRel * Math.max(chip.nImp, chip.n0);
  const Cm = dev.capMedian;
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
  return { n, sig, nCh, EFch: fermiEnergyEV(nCh), ePuddle: fermiEnergyEV(chip.n0) };
}

// the gate voltage at which the channel would be neutral, for the current trap charge
export function diracVoltage(dev, chip, nTrap) { return (E * (chip.nImp + nTrap)) / dev.capMedian; }
