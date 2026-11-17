// Reads a device out of a replayed Fab Studio voxel grid: which 2D material is the channel and where it
// is, which metal electrodes there are and where they touch it, what lies between the channel and the
// back gate (→ gate capacitance per area), and what could stop the device from working.
//
// The channel is one 2D material: graphene (bare, or between hBN) or MoS₂ (a TMD semiconductor). A sample
// holding both — graphene with MoS₂ on top, say — is a heterostructure with its own physics (charge
// transfer, band alignment, parallel conduction); it is recognised (kind 'hybrid') and refused.
// Arrays named gr… describe the channel, whichever material it is (the name is from the graphene days).
//
// Grid conventions (EBL Workbench engine.js): s.grid[z][y·W + x], x lateral, y down the column
// (0 = top of the air head-room), z the slice. Voxels nmLat × nmVert × nmLat nm.
// The top view used here is the (x, z) plane: cell c = z·W + x, a square nmLat on a side.

import { M, MAT_NAMES, isMetal, isResist } from './ebw.js';

const EPS0 = 8.8541878128e-12;
// Gate dielectrics: relative permittivity (out of plane for hBN) and breakdown field (V/m).
// ALD HfO₂ and TiO₂ as deposited (amorphous): κ ≈ 16–20 and 30–60; TiO₂'s small band gap makes it
// leaky and weak (≈ 1–2 MV/cm). Typical literature values, not a calibration.
export const DIEL = {
  [M.SIO2]: { eps: 3.9, ebd: 1.0e9, name: 'SiO₂' },
  [M.SI3N4]: { eps: 7.5, ebd: 0.8e9, name: 'Si₃N₄' },
  [M.HBN]: { eps: 3.5, ebd: 0.8e9, name: 'hBN' },
  [M.HFO2]: { eps: 18, ebd: 0.5e9, name: 'HfO₂' },
  [M.TIO2]: { eps: 40, ebd: 0.15e9, name: 'TiO₂' },
};
export const EPS_R = Object.fromEntries(Object.entries(DIEL).map(([k, v]) => [k, v.eps]));
const dielOf = (m) => DIEL[m] || (isResist(m) ? { eps: 2.6, ebd: 0.3e9, name: MAT_NAMES[m] } : { eps: 3.9, ebd: 0.5e9, name: MAT_NAMES[m] });
// conductors that can act as a back gate: degenerately doped Si is assumed for Si
const GATE_MATS = new Set([M.SI, M.POLYSI, M.AU, M.CR, M.AL, M.METAL]);
// bulk resistivity (Ω·m) and electron mean free path (m) for the thin-film correction
// ρ(t) ≈ ρ_bulk (1 + 3λ / 8t)  (Fuchs–Sondheimer, thick-film limit)
const METAL_RHO = { [M.AU]: [2.44e-8, 38e-9], [M.CR]: [1.25e-7, 10e-9], [M.AL]: [2.7e-8, 19e-9], [M.METAL]: [2.44e-8, 38e-9] };
export function filmResistivity(mat, tNm) {
  const [rho, lam] = METAL_RHO[mat] || METAL_RHO[M.AU];
  return rho * (1 + (3 * lam) / (8 * Math.max(0.5e-9, tNm * 1e-9)));
}

export const CHANNEL_NAME = { graphene: 'graphene', tmd: 'MoS₂', hybrid: 'graphene + MoS₂' };
// thickness of one layer (nm); a transferred flake up to 1 nm thick counts as a monolayer (an AFM step of
// a monolayer on oxide reads 0.7–1 nm)
const LAYER_NM = { GRAPHENE: 0.335, MOS2: 0.65 };

export function extractDevice(engine, flow = [], recipe = null) {
  const s = engine.state, W = s.W, H = s.H, D = s.D, nmV = s.nmVert, h = s.nmLat;
  const N = W * D;
  // which 2D conductors are on the sample
  let nGr = 0, nMo = 0, nBoth = 0;
  for (let z = 0; z < D; z++) { const g = s.grid[z]; for (let x = 0; x < W; x++) { let a = 0, b = 0; for (let y = 0; y < H; y++) { const m = g[y * W + x]; if (m === M.GRAPHENE) a = 1; else if (m === M.MOS2) b = 1; } nGr += a; nMo += b; nBoth += a & b; } }
  const kind = nGr && nMo ? 'hybrid' : nMo ? 'tmd' : 'graphene';
  const CH = kind === 'tmd' ? M.MOS2 : M.GRAPHENE;
  // the channel's thickness as transferred (the voxel grid cannot hold a 0.65 nm layer: the recipe says it)
  const tStep = [...(recipe?.steps || [])].reverse().find((st) => st.type === 'transfer_2d' && String(st.params?.material) === (kind === 'tmd' ? 'MOS2' : 'GRAPHENE'));
  const chThickNm = tStep ? +tStep.params.layerThick || 1 : null;
  const chLayers = chThickNm == null || chThickNm <= 1 ? 1 : Math.max(2, Math.round(chThickNm / LAYER_NM[kind === 'tmd' ? 'MOS2' : 'GRAPHENE']));
  const gr = new Uint8Array(N);          // graphene in the column
  const grY0 = new Int16Array(N).fill(-1), grY1 = new Int16Array(N).fill(-1);
  const metal = new Uint8Array(N);       // electrode metal (the first metal run from the top)
  const metalTop = new Int16Array(N).fill(-1), metalBot = new Int16Array(N).fill(-1);
  const metalG = new Float32Array(N);    // metal sheet conductance, S/□
  const metalOnGate = new Uint8Array(N); // the metal run sits directly on a conductor of the gate
  const topContact = new Uint8Array(N);  // metal directly on the graphene (material id of the touching metal)
  const topHBN = new Uint8Array(N), botHBN = new Uint8Array(N);
  const resistLeft = new Uint8Array(N);
  const capF = new Float32Array(N);      // gate capacitance per area under graphene, F/m²
  const toxNm = new Float32Array(N);
  const vbd = new Float32Array(N);       // gate voltage at which the weakest layer of the stack reaches its breakdown field
  const below = new Uint8Array(N), above = new Uint8Array(N);   // the materials touching the graphene
  const gateMat = new Uint8Array(N);
  const stackKey = new Array(N);
  const surfMat = new Uint8Array(N);     // topmost material (for drawing)
  const surfY = new Int16Array(N);

  for (let z = 0; z < D; z++) {
    const g = s.grid[z];
    for (let x = 0; x < W; x++) {
      const c = z * W + x;
      let y = 0;
      while (y < H && g[y * W + x] === M.AIR) y++;
      surfY[c] = y; surfMat[c] = y < H ? g[y * W + x] : M.AIR;
      for (let yy = y; yy < H; yy++) if (isResist(g[yy * W + x])) { resistLeft[c] = 1; break; }
      // first metal run from the top (resist and air above it are skipped)
      let yy = y;
      while (yy < H && isResist(g[yy * W + x])) yy++;
      if (yy < H && isMetal(g[yy * W + x])) {
        const y0 = yy; const th = {};
        while (yy < H && isMetal(g[yy * W + x])) { const m = g[yy * W + x]; th[m] = (th[m] || 0) + 1; yy++; }
        metal[c] = 1; metalTop[c] = y0; metalBot[c] = yy;
        let gs = 0;
        for (const m in th) { const t = th[m] * nmV; gs += (t * 1e-9) / filmResistivity(+m, t); }
        metalG[c] = gs;
        if (yy < H && GATE_MATS.has(g[yy * W + x]) && !isMetal(g[yy * W + x])) metalOnGate[c] = 1;
      }
      // graphene
      for (let k = y; k < H; k++) {
        if (g[k * W + x] === CH) {
          let e = k; while (e < H && g[e * W + x] === CH) e++;
          gr[c] = 1; grY0[c] = k; grY1[c] = e;
          const over = k > 0 ? g[(k - 1) * W + x] : M.AIR;
          if (isMetal(over)) topContact[c] = over;
          if (over === M.HBN) topHBN[c] = 1;
          if (e < H && g[e * W + x] === M.HBN) botHBN[c] = 1;
          above[c] = above0(g, k, W, x); below[c] = e < H ? g[e * W + x] : M.AIR;
          // dielectric stack down to the gate: capacitors in series, 1/C = Σ tᵢ / (ε₀ εᵢ)
          let inv = 0, tot = 0, kk = e; const layers = [];
          while (kk < H) {
            const m = g[kk * W + x];
            if (GATE_MATS.has(m)) break;
            let r = kk; while (r < H && g[r * W + x] === m) r++;
            const tNm = (r - kk) * nmV, d = dielOf(m);
            inv += (tNm * 1e-9) / d.eps; tot += tNm; layers.push({ m, tNm, ...d });
            kk = r;
          }
          const parts = layers.map((l) => `${MAT_NAMES[l.m]} ${+l.tNm.toPrecision(3)} nm`);
          if (kk < H && inv > 0) {
            capF[c] = EPS0 / inv; toxNm[c] = tot; gateMat[c] = g[kk * W + x];
            // the same displacement D = C·V crosses every layer; the field in layer i is D / (ε₀ εᵢ)
            let vb = Infinity; for (const l of layers) vb = Math.min(vb, (l.ebd * EPS0 * l.eps) / capF[c]);
            vbd[c] = vb;
          }
          stackKey[c] = parts.join(' / ') + (kk < H ? ` on ${MAT_NAMES[g[kk * W + x]]}` : '');
          break;
        }
      }
    }
  }

  // electrodes: 4-connected components of the top-view metal
  const elec = new Int16Array(N).fill(-1);
  const comps = labelComponents(metal, W, D, elec);
  // graphene pieces
  const grComp = new Int16Array(N).fill(-1);
  const grComps = labelComponents(gr, W, D, grComp);

  // edge contacts: a graphene column whose neighbour holds metal at the graphene's height
  const edgeContact = [];   // {c, n (neighbour cell), e (electrode)}
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const c = z * W + x; if (!gr[c] || topContact[c]) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nx >= W || nz < 0 || nz >= D) continue;
      const n = nz * W + nx; if (!metal[n] || gr[n]) continue;
      const gN = s.grid[nz];
      let hit = false; for (let k = grY0[c]; k < grY1[c]; k++) if (isMetal(gN[k * W + nx])) { hit = true; break; }
      if (hit) edgeContact.push({ c, n, e: elec[n] });
    }
  }

  // name the electrodes left → right, then by depth
  const cellA = (h * 1e-3) ** 2;   // µm² per cell
  const E = comps.map((cells, id) => {
    let sx = 0, sz = 0, x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1, nContact = 0, onGate = 0, gsum = 0;
    for (const c of cells) {
      const x = c % W, z = (c / W) | 0; sx += x; sz += z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      if (gr[c] && topContact[c]) nContact++; if (metalOnGate[c]) onGate++; gsum += metalG[c];
    }
    const nEdge = edgeContact.filter((ec) => ec.e === id).length;
    // metal stack at the centroid-most cell
    return { id, cells, n: cells.length, cx: sx / cells.length, cz: sz / cells.length, bb: [x0, z0, x1, z1], areaUm2: cells.length * cellA,
      contactUm2: nContact * cellA, edgeUm: nEdge * h * 1e-3, onGate, gMean: gsum / cells.length };
  });
  const order = E.map((e, i) => i).sort((a, b) => (Math.abs(E[a].cx - E[b].cx) > 2 ? E[a].cx - E[b].cx : E[a].cz - E[b].cz));
  const remap = new Int16Array(E.length); order.forEach((old, k) => { remap[old] = k; });
  for (let c = 0; c < N; c++) if (elec[c] >= 0) elec[c] = remap[elec[c]];
  for (const ec of edgeContact) ec.e = remap[ec.e];
  const electrodes = order.map((old, k) => ({ ...E[old], id: k, name: `E${k + 1}` }));
  // which electrodes touch which graphene piece
  for (const el of electrodes) {
    const set = new Set();
    for (const c of el.cells) if (gr[c] && topContact[c]) set.add(grComp[c]);
    for (const ec of edgeContact) if (ec.e === el.id) set.add(grComp[ec.c]);
    el.grPieces = [...set];
    el.touches = set.size > 0;
    // the metal touching the graphene, and the metal stack
    const touching = {}; for (const c of el.cells) if (topContact[c]) touching[topContact[c]] = (touching[topContact[c]] || 0) + 1;
    const tm = Object.entries(touching).sort((a, b) => b[1] - a[1])[0];
    el.contactMetal = tm ? +tm[0] : (el.edgeUm > 0 ? M.AU : 0);
    el.stack = metalStackAt(s, el, metalTop, metalBot, W);
  }

  // distance (nm) from every graphene cell to the nearest contact, through the graphene (chamfer 3-4)
  const dist = new Float32Array(N).fill(Infinity);
  for (let c = 0; c < N; c++) if (gr[c] && topContact[c]) dist[c] = 0;
  for (const ec of edgeContact) dist[ec.c] = Math.min(dist[ec.c], 0.5);
  chamfer(dist, gr, W, D);
  for (let c = 0; c < N; c++) if (Number.isFinite(dist[c])) dist[c] *= h;

  // floating material, the way lift-off judges it: not connected to the bottom of its slice
  let floating = 0;
  for (let z = 0; z < D; z++) floating += floatingVoxels(s.grid[z], W, H);

  // the channel's width: twice the largest distance from a channel cell to the channel's edge (nm)
  const dEdge = new Float32Array(N).fill(Infinity);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { const c = z * W + x; if (gr[c] && (x === 0 || z === 0 || x === W - 1 || z === D - 1 || !gr[c - 1] || !gr[c + 1] || !gr[c - W] || !gr[c + W])) dEdge[c] = 0.5; }
  chamfer(dEdge, gr, W, D);
  let dMax = 0; for (let c = 0; c < N; c++) if (gr[c] && !topContact[c] && Number.isFinite(dEdge[c]) && dEdge[c] > dMax) dMax = dEdge[c];
  const widthNm = 2 * dMax * h;

  const grCells = gr.reduce((a, v) => a + v, 0);
  const caps = []; for (let c = 0; c < N; c++) if (gr[c] && capF[c] > 0) caps.push(capF[c]);
  caps.sort((a, b) => a - b);
  const capMedian = caps.length ? caps[caps.length >> 1] : 0;
  const stacks = {}; for (let c = 0; c < N; c++) if (gr[c] && stackKey[c]) stacks[stackKey[c]] = (stacks[stackKey[c]] || 0) + 1;
  const mainStack = Object.entries(stacks).sort((a, b) => b[1] - a[1])[0];
  const toxs = []; for (let c = 0; c < N; c++) if (gr[c] && toxNm[c] > 0) toxs.push(toxNm[c]);
  toxs.sort((a, b) => a - b);

  const dev = {
    W, D, h, nmVert: nmV, N,
    kind, chMat: CH, chName: CHANNEL_NAME[kind], chThickNm, chLayers, widthNm, hybridUm2: nBoth * cellA,
    gr, grY0, grY1, grComp, grPieces: grComps.map((cells, i) => ({ id: i, n: cells.length, areaUm2: cells.length * cellA })),
    metal, metalG, metalTop, metalBot, metalOnGate, elec, electrodes, topContact, edgeContact, topHBN, botHBN, resistLeft,
    capF, toxNm, gateMat, surfMat, surfY, distNm: dist, floating, vbd, below, above,
    vbdNom: minOver(vbd, gr), belowMain: majority(below, gr), aboveMain: majority(above, gr), stackLayers: stackAtMedian(s, gr, grY1, W, D, nmV),
    grAreaUm2: grCells * cellA, capMedian, toxMin: toxs[0] || 0, toxMax: toxs[toxs.length - 1] || 0,
    mainStack: mainStack ? mainStack[0] : '',
    fracTopHBN: frac(topHBN, gr), fracBotHBN: frac(botHBN, gr),
    flow,
  };
  dev.checks = deviceChecks(dev);
  return dev;
}

function minOver(a, mask) { let v = Infinity; for (let i = 0; i < a.length; i++) if (mask[i] && a[i] > 0 && a[i] < v) v = a[i]; return Number.isFinite(v) ? v : 0; }
function majority(a, mask) { const cnt = new Map(); for (let i = 0; i < a.length; i++) if (mask[i]) cnt.set(a[i], (cnt.get(a[i]) || 0) + 1); let best = 0, n = -1; for (const [k, v] of cnt) if (v > n) { n = v; best = k; } return best; }
// the gate stack (bottom of the graphene down to the gate) at the first graphene column of the most common stack
function stackAtMedian(s, gr, grY1, W, D, nmV) {
  for (let c = 0; c < gr.length; c++) {
    if (!gr[c]) continue;
    const x = c % W, z = (c / W) | 0, g = s.grid[z], out = [];
    for (let k = grY1[c]; k < s.H;) { const m = g[k * W + x]; if (GATE_MATS.has(m)) { out.push({ m, gate: true }); break; } let r = k; while (r < s.H && g[r * W + x] === m) r++; out.push({ m, tNm: (r - k) * nmV, ...dielOf(m) }); k = r; }
    return out;
  }
  return [];
}
function above0(g, k, W, x) { return k > 0 ? g[(k - 1) * W + x] : M.AIR; }

function frac(a, mask) { let n = 0, k = 0; for (let i = 0; i < a.length; i++) if (mask[i]) { n++; if (a[i]) k++; } return n ? k / n : 0; }

function metalStackAt(s, el, metalTop, metalBot, W) {
  // the cell of the electrode nearest its centroid that has metal
  let best = el.cells[0], bd = Infinity;
  for (const c of el.cells) { const x = c % W, z = (c / W) | 0, d = (x - el.cx) ** 2 + (z - el.cz) ** 2; if (d < bd) { bd = d; best = c; } }
  const x = best % W, z = (best / W) | 0, g = s.grid[z], runs = [];
  for (let y = metalTop[best]; y < metalBot[best];) { const m = g[y * W + x]; let e = y; while (e < metalBot[best] && g[e * W + x] === m) e++; runs.push({ m, nm: (e - y) * s.nmVert }); y = e; }
  return runs.reverse();   // bottom first: the adhesion layer, then the rest
}

function labelComponents(mask, W, D, out) {
  const comps = [], q = new Int32Array(W * D);
  for (let c0 = 0; c0 < W * D; c0++) {
    if (!mask[c0] || out[c0] >= 0) continue;
    const id = comps.length, cells = [];
    let head = 0, tail = 0; q[tail++] = c0; out[c0] = id;
    while (head < tail) {
      const c = q[head++]; cells.push(c);
      const x = c % W, z = (c / W) | 0;
      if (x > 0 && mask[c - 1] && out[c - 1] < 0) { out[c - 1] = id; q[tail++] = c - 1; }
      if (x < W - 1 && mask[c + 1] && out[c + 1] < 0) { out[c + 1] = id; q[tail++] = c + 1; }
      if (z > 0 && mask[c - W] && out[c - W] < 0) { out[c - W] = id; q[tail++] = c - W; }
      if (z < D - 1 && mask[c + W] && out[c + W] < 0) { out[c + W] = id; q[tail++] = c + W; }
    }
    comps.push(cells);
  }
  return comps;
}

// chamfer distance (in cells, 3-4 metric / 3) inside mask
function chamfer(d, mask, W, D) {
  const a = 1, b = 4 / 3;
  for (let pass = 0; pass < 2; pass++) {
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const c = z * W + x; if (!mask[c]) continue;
      let v = d[c];
      if (x > 0 && mask[c - 1]) v = Math.min(v, d[c - 1] + a);
      if (z > 0 && mask[c - W]) v = Math.min(v, d[c - W] + a);
      if (x > 0 && z > 0 && mask[c - W - 1]) v = Math.min(v, d[c - W - 1] + b);
      if (x < W - 1 && z > 0 && mask[c - W + 1]) v = Math.min(v, d[c - W + 1] + b);
      d[c] = v;
    }
    for (let z = D - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) {
      const c = z * W + x; if (!mask[c]) continue;
      let v = d[c];
      if (x < W - 1 && mask[c + 1]) v = Math.min(v, d[c + 1] + a);
      if (z < D - 1 && mask[c + W]) v = Math.min(v, d[c + W] + a);
      if (x < W - 1 && z < D - 1 && mask[c + W + 1]) v = Math.min(v, d[c + W + 1] + b);
      if (x > 0 && z < D - 1 && mask[c + W - 1]) v = Math.min(v, d[c + W - 1] + b);
      d[c] = v;
    }
  }
}

function floatingVoxels(g, W, H) {
  const anchored = new Uint8Array(W * H), q = new Int32Array(W * H);
  let head = 0, tail = 0;
  for (let x = 0; x < W; x++) { const i = (H - 1) * W + x; if (g[i] !== M.AIR) { anchored[i] = 1; q[tail++] = i; } }
  while (head < tail) {
    const i = q[head++], x = i % W, y = (i / W) | 0;
    if (x > 0 && !anchored[i - 1] && g[i - 1] !== M.AIR) { anchored[i - 1] = 1; q[tail++] = i - 1; }
    if (x < W - 1 && !anchored[i + 1] && g[i + 1] !== M.AIR) { anchored[i + 1] = 1; q[tail++] = i + 1; }
    if (y > 0 && !anchored[i - W] && g[i - W] !== M.AIR) { anchored[i - W] = 1; q[tail++] = i - W; }
    if (y < H - 1 && !anchored[i + W] && g[i + W] !== M.AIR) { anchored[i + W] = 1; q[tail++] = i + W; }
  }
  let n = 0; for (let i = 0; i < W * H; i++) if (g[i] !== M.AIR && !anchored[i]) n++;
  return n;
}

// ------------------------------------------------------------------ checks
// {level: 'ok' | 'warn' | 'fail', title, text}; any 'fail' means no measurement is possible.
export function deviceChecks(dev) {
  const out = [], um2 = (v) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toFixed(3)) + ' µm²';
  const failed = (dev.flow || []).filter((f) => !f.ok);
  out.push(failed.length
    ? { level: 'warn', title: 'Recipe replay', text: `${failed.length} step(s) could not run: ${failed.map((f) => `${f.type} (${f.error})`).join('; ')}. The device below is what the other steps made.` }
    : { level: 'ok', title: 'Recipe replay', text: `All ${(dev.flow || []).length} steps ran in the EBL Workbench fab engine.` });

  const ch = dev.chName, tmd = dev.kind === 'tmd', Ch = tmd ? 'MoS₂' : 'Graphene';
  if (dev.kind === 'hybrid') {
    out.push({ level: 'fail', title: 'Graphene and MoS₂ together', text: `This sample holds both graphene and MoS₂${dev.hybridUm2 > 0 ? ` (stacked on ${um2(dev.hybridUm2)})` : ''}: a heterostructure. The calculations are not yet capable of handling more complex systems than a single channel material: graphene, hBN/graphene/hBN, or MoS₂ (bare or between hBN). Two conductors in contact exchange charge and conduct in parallel, which this model does not describe.` });
  } else if (!dev.grAreaUm2) {
    out.push({ level: 'fail', title: '2D material', text: 'There is no graphene or MoS₂ on the sample. Add a "Transfer 2D material" step, and check that no etch step (O₂ plasma for graphene, SF₆ for MoS₂ and hBN) removed it.' });
  } else {
    const p = dev.grPieces.length;
    const what = tmd ? `MoS₂, ${dev.chLayers === 1 ? 'a monolayer' : `${dev.chLayers} layers (${dev.chThickNm} nm)`}: an n-type semiconductor` : dev.fracTopHBN > 0.5 && dev.fracBotHBN > 0.5 ? 'graphene between hBN (hBN/graphene/hBN)' : 'graphene';
    out.push({ level: 'ok', title: Ch, text: `${um2(dev.grAreaUm2)} of ${what}${p > 1 ? `, in ${p} separate pieces` : ''}.` + (tmd || (dev.fracTopHBN > 0.5 && dev.fracBotHBN > 0.5) ? (tmd && dev.fracTopHBN > 0.5 ? ' Covered by hBN.' : '') + (tmd && dev.fracBotHBN > 0.5 ? ' On hBN.' : '') : (dev.fracTopHBN > 0.5 ? ' Covered by hBN.' : '') + (dev.fracBotHBN > 0.5 ? ' On hBN.' : '')) });
    if (!tmd && dev.chLayers > 1) out.push({ level: 'warn', title: 'Few-layer graphene', text: `The graphene was transferred ${dev.chThickNm} nm thick (about ${dev.chLayers} layers). The model is for single-layer graphene: bilayer and thicker graphene have other bands (massive carriers, screening between the layers), so read the numbers as those of a monolayer.` });
    if (tmd && dev.chLayers > 15) out.push({ level: 'warn', title: 'Thick MoS₂', text: `${dev.chLayers} layers: the gate only reaches the bottom few layers and the current has to cross the layers from the top contacts. The model treats the flake as one few-layer sheet.` });
  }

  if (dev.floating > 0) out.push({ level: 'warn', title: 'Floating material', text: `${dev.floating} voxels are not connected to the substrate. Lift-off should have removed them; they are ignored.` });
  const resistCells = dev.resistLeft.reduce((a, v) => a + v, 0);
  if (resistCells) out.push({ level: 'warn', title: 'Resist left on the sample', text: `Resist still covers ${um2(resistCells * (dev.h * 1e-3) ** 2)}. Strip it before measuring; resist on the channel dopes the ${ch} and lowers its mobility.` });

  const E = dev.electrodes;
  if (!E.length) out.push({ level: 'fail', title: 'Electrodes', text: 'No metal on the sample: deposit contacts (e.g. Cr/Au) through a resist mask and lift off.' });
  else {
    const touching = E.filter((e) => e.touches);
    const desc = E.map((e) => `${e.name}: ${um2(e.areaUm2)}${e.touches ? `, ${e.contactUm2 > 0 ? um2(e.contactUm2) + ' on ' + ch : ''}${e.edgeUm > 0 ? `${e.contactUm2 > 0 ? ', ' : ''}${e.edgeUm.toFixed(2)} µm edge contact` : ''}` : ', not on the ' + ch}`).join('; ');
    out.push({ level: touching.length >= 2 ? 'ok' : 'fail', title: `${E.length} electrode${E.length > 1 ? 's' : ''}`, text: desc + '.' + (touching.length < 2 ? ` At least two electrodes must touch the same piece of ${ch} to pass a current through it.` : '') });
    const shorted = E.filter((e) => e.onGate > 0);
    if (shorted.length) out.push({ level: 'fail', title: 'Electrode on the gate', text: `${shorted.map((e) => e.name).join(', ')} sit${shorted.length > 1 ? '' : 's'} directly on the gate conductor: the gate would short to the contacts. Put a dielectric under the metal.` });
    // two contacting electrodes on one piece
    const byPiece = {}; for (const e of touching) for (const p of e.grPieces) (byPiece[p] = byPiece[p] || []).push(e.name);
    const ok = Object.values(byPiece).filter((l) => l.length >= 2);
    if (touching.length >= 2) out.push(ok.length
      ? { level: 'ok', title: 'Current path', text: ok.map((l) => `${l.join(', ')} share a ${ch} channel`).join('; ') + '.' }
      : { level: 'fail', title: 'Current path', text: `The contacted electrodes sit on different, unconnected pieces of ${ch}: no current can flow between them.` });
    const encapsulatedNoContact = dev.fracTopHBN > 0.5 && E.every((e) => e.contactUm2 === 0 && e.edgeUm === 0);
    if (encapsulatedNoContact) out.push({ level: 'fail', title: 'Contacts on hBN', text: `The metal lands on the hBN, not on the ${ch}. An encapsulated channel needs edge contacts: etch through the stack where the metal goes (SF₆ for hBN${tmd ? ' and MoS₂' : ', O₂ plasma for graphene'}), then deposit.` });
  }

  if (dev.grAreaUm2) {
    if (!dev.capMedian) out.push({ level: 'fail', title: 'Back gate', text: `No conductor below the ${ch} with a dielectric in between: there is no gate.` });
    else {
      const nPerV = dev.capMedian / 1.602176634e-19 * 1e-4;   // cm⁻² per volt
      const uniform = dev.toxMax - dev.toxMin <= 2 * dev.nmVert;
      out.push({ level: uniform ? 'ok' : 'warn', title: 'Back gate', text: `${dev.mainStack}. C = ${(dev.capMedian * 1e5).toFixed(2)} nF/cm² → ${(nPerV / 1e11).toFixed(2)}·10¹¹ carriers/cm² per volt.` + (uniform ? '' : ` The dielectric under the ${ch} varies (${dev.toxMin.toFixed(0)}–${dev.toxMax.toFixed(0)} nm); each place is gated with its own capacitance.`) });
      // series stack: the same D = C·V crosses every layer, so the high-k layers carry a small field and the
      // low-k (or weak) layer breaks first
      const L = dev.stackLayers.filter((l) => !l.gate);
      const weakest = L.reduce((a, l) => { const v = (l.ebd * 8.8541878128e-12 * l.eps) / dev.capMedian; return !a || v < a.v ? { l, v } : a; }, null);
      const safe = 0.5 * dev.vbdNom;
      const multi = L.length > 1 ? ` The layers are capacitors in series, 1/C = Σ tᵢ/(ε₀εᵢ); each carries the field D/(ε₀εᵢ), so ${weakest ? weakest.l.name : 'the weakest layer'} breaks first.` : '';
      out.push({ level: 'ok', title: 'Safe gate range', text: `About ±${safe.toFixed(safe < 10 ? 1 : 0)} V (half the breakdown voltage, ≈ ${dev.vbdNom.toFixed(dev.vbdNom < 10 ? 1 : 0)} V).${multi} A broken gate dielectric ruins the chip.` });
      if (L.some((l) => l.m === M.TIO2)) out.push({ level: 'warn', title: 'Leaky dielectric', text: 'TiO₂ has a small band gap (≈ 3.2 eV): expect gate leakage and early breakdown. It gives a high capacitance, but is rarely used alone as a gate dielectric.' });
      dev.safeGateV = safe;
    }
  }
  dev.ok = !out.some((c) => c.level === 'fail');
  return out;
}

// the electrode under a point (top-view cell), or -1
export function electrodeAt(dev, xNm, zNm) {
  const x = Math.floor(xNm / dev.h), z = Math.floor(zNm / dev.h);
  if (x < 0 || x >= dev.W || z < 0 || z >= dev.D) return -1;
  return dev.elec[z * dev.W + x];
}
