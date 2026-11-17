// Finite-element model of the device: ∇·(σ ∇φ) = 0 on two sheets.
//
//   channel layer    (graphene or MoS₂; "graphene" below) bilinear (Q1) square elements, one per top-view cell that holds it,
//                    with the local sheet conductance σ(x, z) from transport.js
//   metal layer      the same elements on the electrode metal, σ_m = Σ t/ρ(t) of its films
//   coupling         where metal lies on the graphene, an interface conductance A/ρ_c per cell
//                    (specific contact resistivity ρ_c, Ω·m²) between the two layers' nodes;
//                    where metal meets the graphene's edge, h/ρ_edge per cell edge
//
// Nodes sit on the cell corners, so the mesh is the fab engine's own voxel grid seen from above.
// Probes are Dirichlet nodes on the metal (all metal nodes within the tip radius). The system is
// solved by conjugate gradients with a symmetric Gauss–Seidel preconditioner, warm-started from the
// previous gate voltage. Everything is linear in the bias: one solve at 1 V gives every reading.

const KREF = [4, -1, -2, -1, -1, 4, -1, -2, -2, -1, 4, -1, -1, -2, -1, 4].map((v) => v / 6);

export function buildFem(dev, chip, { metal = true } = {}) {
  const W = dev.W, D = dev.D, NX = W + 1, NP = NX * (D + 1), h = dev.h * 1e-9;
  const gNode = new Int32Array(NP).fill(-1), mNode = new Int32Array(NP).fill(-1);
  let nU = 0;
  const corners = (c) => { const x = c % W, z = (c / W) | 0, p = z * NX + x; return [p, p + 1, p + NX + 1, p + NX]; };
  for (let c = 0; c < dev.N; c++) if (dev.gr[c]) for (const p of corners(c)) if (gNode[p] < 0) gNode[p] = nU++;
  const nG = nU;
  if (metal) for (let c = 0; c < dev.N; c++) if (dev.metal[c]) for (const p of corners(c)) if (mNode[p] < 0) mNode[p] = nU++;
  const n = nU;
  // coarse aggregates for the preconditioner: one per electrode (its metal nodes), and blocks of
  // B×B graphene nodes, B chosen so that there are at most ~120 graphene aggregates
  const group = new Int32Array(n).fill(-1);
  const nE = metal ? dev.electrodes.length : 0;
  if (metal) for (let c = 0; c < dev.N; c++) if (dev.metal[c] && dev.elec[c] >= 0) for (const p of corners(c)) if (group[mNode[p]] < 0) group[mNode[p]] = dev.elec[c];
  const B = Math.max(2, Math.ceil(Math.sqrt(nG / 120))), BX = Math.ceil(NX / B);
  const blockId = new Map();
  for (let p = 0; p < NP; p++) {
    const i = gNode[p]; if (i < 0) continue;
    const bz = Math.floor(Math.floor(p / NX) / B), bx = Math.floor((p % NX) / B), b = bz * BX + bx;
    if (!blockId.has(b)) blockId.set(b, nE + blockId.size);
    group[i] = blockId.get(b);
  }
  const nGroups = nE + blockId.size;
  // pattern: per row a small map col → slot
  const rows = Array.from({ length: n }, () => new Map());
  const add = (i, j) => { if (!rows[i].has(j)) rows[i].set(j, -1); };
  const gElems = [];
  for (let c = 0; c < dev.N; c++) if (dev.gr[c]) {
    const q = corners(c).map((p) => gNode[p]); gElems.push(c);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) add(q[a], q[b]);
  }
  const mElems = [];
  if (metal) for (let c = 0; c < dev.N; c++) if (dev.metal[c]) {
    const q = corners(c).map((p) => mNode[p]); mElems.push(c);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) add(q[a], q[b]);
  }
  const couples = [];   // [gi, mi, conductance]
  if (metal) {
    // this chip's contacts, electrode by electrode (chip.contactQ: 1 = as made, 0 = open; an open contact
    // keeps a vanishing conductance so that its metal is not cut loose from the equations)
    const q = (e) => { const f = chip.contactQ?.[e]; return f == null ? 1 : Math.max(f, 1e-12); };
    const gc = (h * h) / chip.rhoC;
    for (let c = 0; c < dev.N; c++) if (dev.gr[c] && dev.topContact[c] && dev.metal[c]) for (const p of corners(c)) couples.push([gNode[p], mNode[p], (gc / 4) * q(dev.elec[c])]);
    const ge = h / chip.rhoEdge;
    for (const ec of dev.edgeContact) {
      const cx = ec.c % W, cz = (ec.c / W) | 0, nx = ec.n % W, nz = (ec.n / W) | 0, [p00, p10, p11, p01] = corners(ec.c);
      const shared = nx > cx ? [p10, p11] : nx < cx ? [p00, p01] : nz > cz ? [p01, p11] : [p00, p10];
      for (const p of shared) if (gNode[p] >= 0 && mNode[p] >= 0) couples.push([gNode[p], mNode[p], (ge / 2) * q(ec.e)]);
    }
    for (const [a, b] of couples) { add(a, a); add(b, b); add(a, b); add(b, a); }
  }
  // CSR
  const rowPtr = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) rowPtr[i + 1] = rowPtr[i] + rows[i].size;
  const nnz = rowPtr[n], col = new Int32Array(nnz), diagPos = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const cols = [...rows[i].keys()].sort((a, b) => a - b);
    let k = rowPtr[i];
    for (const j of cols) { rows[i].set(j, k); col[k] = j; if (j === i) diagPos[i] = k; k++; }
  }
  const slot = (i, j) => rows[i].get(j);
  const gPos = new Int32Array(gElems.length * 16);
  gElems.forEach((c, e) => { const q = corners(c).map((p) => gNode[p]); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) gPos[e * 16 + a * 4 + b] = slot(q[a], q[b]); });
  const valConst = new Float64Array(nnz);
  for (const c of mElems) { const q = corners(c).map((p) => mNode[p]), s = dev.metalG[c]; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) valConst[slot(q[a], q[b])] += s * KREF[a * 4 + b]; }
  // the contact couplings are kept apart from the metal: a semiconductor's contacts depend on the gate
  // (setSheet's second argument scales them), graphene's do not
  const cIdx = new Int32Array(couples.length * 4), cVal = new Float64Array(couples.length * 4);
  couples.forEach(([a, b, g], i) => { cIdx.set([slot(a, a), slot(b, b), slot(a, b), slot(b, a)], i * 4); cVal.set([g, g, -g, -g], i * 4); });
  rows.length = 0;

  const val = new Float64Array(nnz);
  const sys = { dev, n, nG, NX, NP, gNode, mNode, rowPtr, col, val, diagPos, gElems, gPos, valConst, corners, group, nGroups, x: new Float64Array(n), lastIters: 0 };

  // sig: sheet conductance per cell; contactScale: the contact conductances × this (1 = as built)
  sys.setSheet = (sig, contactScale = 1) => {
    val.set(valConst);
    for (let k = 0; k < cIdx.length; k++) val[cIdx[k]] += contactScale * cVal[k];
    for (let e = 0; e < gElems.length; e++) { const s = sig[gElems[e]], o = e * 16; for (let k = 0; k < 16; k++) val[gPos[o + k]] += s * KREF[k]; }
  };
  // Dirichlet nodes of a probe: metal nodes (or graphene nodes when there is no metal layer) within r of the point
  sys.probeNodes = (xNm, zNm, rNm, layer = 'metal') => {
    const map = layer === 'metal' ? mNode : gNode, out = [], hn = dev.h;
    const r = Math.max(rNm, hn * 0.75), x0 = Math.floor((xNm - r) / hn), x1 = Math.ceil((xNm + r) / hn), z0 = Math.floor((zNm - r) / hn), z1 = Math.ceil((zNm + r) / hn);
    for (let zz = Math.max(0, z0); zz <= Math.min(D, z1); zz++) for (let xx = Math.max(0, x0); xx <= Math.min(W, x1); xx++) {
      const p = zz * NX + xx; if (map[p] < 0) continue;
      if ((xx * hn - xNm) ** 2 + (zz * hn - zNm) ** 2 <= r * r) out.push(map[p]);
    }
    return out;
  };
  // solve with fixed[i] = value for the Dirichlet nodes; returns {x, iters, res}
  // tol: residual relative to that of a zero interior; with the update-size test the potentials are good to ~1e-6 of the drive, far below the 0.2 % noise
  // src: [[node, current A]] injected (a leak from the gate through a broken dielectric)
  sys.solve = (fixed, { tol = 1e-8, maxIter = 4000, warm = true, src = null } = {}) => solvePCG(sys, fixed, tol, maxIter, warm, { ...(sys.opts || {}), src });
  sys.addDiag = (i, g) => { val[diagPos[i]] += g; };
  // current flowing out of a set of nodes (A·x summed over them)
  sys.reaction = (nodes) => { let I = 0; const x = sys.x; for (const i of nodes) for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) I += val[k] * x[col[k]]; return I; };
  sys.mean = (nodes) => { let s = 0; for (const i of nodes) s += sys.x[i]; return nodes.length ? s / nodes.length : NaN; };
  return sys;
}

// Preconditioned CG. The preconditioner is two-level: symmetric Gauss–Seidel for the local error plus
// a coarse correction with one unknown per electrode. An electrode joined to the rest only through a
// thin graphene arm (a voltage probe) is a nearly free metal island; Gauss–Seidel alone moves its
// potential very slowly, the coarse step moves it as a whole. Convergence is judged on the residual
// and on the size of the last update (in volts, for a 1 V drive), so an island cannot stop the
// solve early by having a small residual.
function solvePCG(sys, fixed, tol, maxIter, warm, opts) {
  const { n, rowPtr, col, val, diagPos, group, nGroups } = sys, x = sys.x;
  if (!sys.buf) sys.buf = { isFix: new Uint8Array(n), r: new Float64Array(n), z: new Float64Array(n), p: new Float64Array(n), q: new Float64Array(n), b: new Float64Array(n) };
  const { isFix, r, z, p, q, b } = sys.buf;
  isFix.fill(0); b.fill(0);
  if (opts.src) for (const [i, I] of opts.src) b[i] += I;
  if (!warm) x.fill(0);
  for (const [i, v] of fixed) { isFix[i] = 1; x[i] = v; }
  const mul = (src, dst) => {
    for (let i = 0; i < n; i++) { let s = 0; for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) s += val[k] * src[col[k]]; dst[i] = s; }
  };
  // coarse matrix Ac = Eᵀ A E over the free metal nodes of each electrode (dense, tiny), factored once per solve
  const G = nGroups, Ac = new Float64Array(G * G);
  for (let i = 0; i < n; i++) {
    const gi = group[i]; if (gi < 0 || isFix[i]) continue;
    for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) { const j = col[k], gj = group[j]; if (gj >= 0 && !isFix[j]) Ac[gi * G + gj] += val[k]; }
  }
  const active = []; for (let a = 0; a < G; a++) if (Ac[a * G + a] > 1e-30) active.push(a);
  const m = active.length, L = new Float64Array(m * m);   // Cholesky of the active block
  let coarseOK = m > 0 && opts.coarse !== false;
  for (let a = 0; a < m && coarseOK; a++) for (let b = 0; b <= a; b++) {
    let s = Ac[active[a] * G + active[b]];
    for (let k = 0; k < b; k++) s -= L[a * m + k] * L[b * m + k];
    if (a === b) { if (!(s > 0)) { coarseOK = false; break; } L[a * m + a] = Math.sqrt(s); } else L[a * m + b] = s / L[b * m + b];
  }
  const cr = new Float64Array(G), cy = new Float64Array(m);
  const coarse = (rr, zz) => {
    if (!coarseOK) return;
    cr.fill(0); for (let i = 0; i < n; i++) if (group[i] >= 0 && !isFix[i]) cr[group[i]] += rr[i];
    for (let a = 0; a < m; a++) { let s = cr[active[a]]; for (let k = 0; k < a; k++) s -= L[a * m + k] * cy[k]; cy[a] = s / L[a * m + a]; }
    for (let a = m - 1; a >= 0; a--) { let s = cy[a]; for (let k = a + 1; k < m; k++) s -= L[k * m + a] * cy[k]; cy[a] = s / L[a * m + a]; }
    cr.fill(0); for (let a = 0; a < m; a++) cr[active[a]] = cy[a];
    for (let i = 0; i < n; i++) if (group[i] >= 0 && !isFix[i]) zz[i] += cr[group[i]];
  };
  // symmetric Gauss–Seidel on the free nodes: z = (D+U)⁻¹ D (D+L)⁻¹ r, plus the coarse step
  const precond = (rr, zz) => {
    for (let i = 0; i < n; i++) {
      if (isFix[i]) { zz[i] = 0; continue; }
      let s = rr[i]; for (let k = rowPtr[i]; k < diagPos[i]; k++) { const j = col[k]; if (!isFix[j]) s -= val[k] * zz[j]; }
      zz[i] = s / val[diagPos[i]];
    }
    for (let i = 0; i < n; i++) if (!isFix[i]) zz[i] *= val[diagPos[i]];
    for (let i = n - 1; i >= 0; i--) {
      if (isFix[i]) continue;
      let s = zz[i]; for (let k = diagPos[i] + 1; k < rowPtr[i + 1]; k++) { const j = col[k]; if (!isFix[j]) s -= val[k] * zz[j]; }
      zz[i] = s / val[diagPos[i]];
    }
    coarse(rr, zz);
  };
  // reference scale: the residual a zero interior would have
  let ref = 0;
  { z.fill(0); for (const [i, v] of fixed) z[i] = v; mul(z, q); for (let i = 0; i < n; i++) if (!isFix[i]) ref += (q[i] - b[i]) ** 2; }
  ref = Math.sqrt(ref) || 1;
  mul(x, r);
  let rn0 = 0;
  for (let i = 0; i < n; i++) { r[i] = isFix[i] ? 0 : b[i] - r[i]; rn0 += r[i] * r[i]; }
  precond(r, z); p.set(z);
  let rz = 0; for (let i = 0; i < n; i++) rz += r[i] * z[i];
  let it = 0, res = Math.sqrt(rn0) / ref, calm = 0;
  const stepTol = opts.stepTol || 1e-6;   // V per 1 V drive: 0.0001 %, far below the 0.2 % noise
  for (; it < maxIter; it++) {
    if (res <= tol && calm >= 2) break;
    mul(p, q);
    let pq = 0; for (let i = 0; i < n; i++) { if (isFix[i]) q[i] = 0; pq += p[i] * q[i]; }
    if (!(pq > 0)) break;
    const a = rz / pq;
    let rn = 0, step = 0;
    for (let i = 0; i < n; i++) { if (isFix[i]) continue; const d = a * p[i]; x[i] += d; if (Math.abs(d) > step) step = Math.abs(d); r[i] -= a * q[i]; rn += r[i] * r[i]; }
    res = Math.sqrt(rn) / ref;
    calm = step < stepTol ? calm + 1 : 0;
    precond(r, z);
    let rz2 = 0; for (let i = 0; i < n; i++) rz2 += r[i] * z[i];
    const b = rz2 / rz; rz = rz2;
    for (let i = 0; i < n; i++) p[i] = isFix[i] ? 0 : z[i] + b * p[i];
  }
  sys.lastIters = it;
  return { iters: it, res };
}

// L/W of the graphene between two electrodes with ideal contacts (σ = 1 S/□ everywhere): the number
// of squares, from the same FEM with the contact areas held at 1 V and 0 V.
export function squaresBetween(dev, eA, eB) {
  const sys = buildFem(dev, null, { metal: false });
  const sig = new Float32Array(dev.N); for (let c = 0; c < dev.N; c++) sig[c] = dev.gr[c] ? 1 : 0;
  sys.setSheet(sig);
  const fixed = new Map(), nodesA = [];
  const W = dev.W;
  for (let c = 0; c < dev.N; c++) {
    if (!dev.gr[c]) continue;
    const e = dev.topContact[c] ? dev.elec[c] : -1;
    if (e !== eA && e !== eB) continue;
    for (const p of sys.corners(c)) { const i = sys.gNode[p]; fixed.set(i, e === eA ? 1 : 0); if (e === eA) nodesA.push(i); }
  }
  for (const ec of dev.edgeContact) {
    if (ec.e !== eA && ec.e !== eB) continue;
    const cx = ec.c % W, cz = (ec.c / W) | 0, nx = ec.n % W, nz = (ec.n / W) | 0, [p00, p10, p11, p01] = sys.corners(ec.c);
    for (const p of nx > cx ? [p10, p11] : nx < cx ? [p00, p01] : nz > cz ? [p01, p11] : [p00, p10]) { const i = sys.gNode[p]; fixed.set(i, ec.e === eA ? 1 : 0); if (ec.e === eA) nodesA.push(i); }
  }
  if (!nodesA.length || fixed.size === nodesA.length) return NaN;
  sys.solve([...fixed], { warm: false, tol: 1e-10 });
  const I = sys.reaction([...new Set(nodesA)]);
  return I > 0 ? 1 / I : Infinity;
}
