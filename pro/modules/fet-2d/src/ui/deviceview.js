// The device seen from above, and the finite-element fields on it.
//
// Modes: 'top' (materials and probes), 'phi' (potential, with equipotentials), 'j' (current density,
// with arrows), 'n' (carrier density). The probes can be placed and dragged in every mode.
// Layout: a legend column on the left (labels beside the device, never on it), axes in µm, a colour
// bar on the right in the field modes. World z (the fab engine's slice axis) points up.

import { fitCanvas, ticks, viridis, inferno, diverging, si } from './util.js';
import { M, MAT_COLOR } from '../core/ebw.js';
import { electrodeAt } from '../core/device.js';
import { PROBES } from '../core/measure.js';

export const PROBE_COLORS = { S: '#dc2626', D: '#2563eb', V1: '#16a34a', V2: '#d97706' };

export function createDeviceView(canvas, { onProbe, onHover } = {}) {
  let dev = null, mode = 'top', probes = {}, placing = null, field = null, showMesh = false, bd = null;
  let geo = null, base = null, drag = null;

  function baseRaster() {
    const W = dev.W, D = dev.D, img = new ImageData(W, D), d = img.data;
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const c = z * W + x, o = ((D - 1 - z) * W + x) * 4;
      let col;
      if (dev.metal[c]) col = dev.gr[c] && dev.topContact[c] ? [186, 140, 44] : [226, 186, 86];
      else if (dev.resistLeft[c]) col = [255, 170, 195];
      else if (dev.gr[c]) col = dev.topHBN[c] ? [120, 140, 175] : [92, 94, 102];
      else { const m = MAT_COLOR[dev.surfMat[c]] || [200, 210, 220]; col = [m[0] * 0.55 + 255 * 0.45, m[1] * 0.55 + 255 * 0.45, m[2] * 0.55 + 255 * 0.45]; }
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
    }
    const off = document.createElement('canvas'); off.width = W; off.height = D; off.getContext('2d').putImageData(img, 0, 0);
    return off;
  }

  // per-cell field values for the current mode: {val: Float32Array, range: [a, b], cmap, unit, label}
  function cellField() {
    if (!field || !field.fem || mode === 'top') return null;
    const { fem, sheet, vScale } = field, W = dev.W, N = dev.N, x = fem.x, NX = fem.NX;
    const val = new Float32Array(N).fill(NaN), metalVal = new Float32Array(N).fill(NaN);
    const corner = (map, c) => { const xx = c % W, zz = (c / W) | 0, p = zz * NX + xx; return [map[p], map[p + 1], map[p + NX + 1], map[p + NX]]; };
    if (mode === 'phi') {
      let lo = Infinity, hi = -Infinity;
      for (let c = 0; c < N; c++) {
        if (dev.gr[c]) { const q = corner(fem.gNode, c); val[c] = vScale * 0.25 * (x[q[0]] + x[q[1]] + x[q[2]] + x[q[3]]); }
        if (dev.metal[c]) { const q = corner(fem.mNode, c); if (q[0] >= 0) metalVal[c] = vScale * 0.25 * (x[q[0]] + x[q[1]] + x[q[2]] + x[q[3]]); }
        for (const v of [val[c], metalVal[c]]) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      }
      return { val, metalVal, range: [Math.min(0, lo), Math.max(hi, lo + 1e-12)], cmap: viridis, unit: 'V', label: 'potential φ', fmt: (v) => si(v, 'V') };
    }
    if (mode === 'j') {
      const h = dev.h * 1e-9, jx = new Float32Array(N), jz = new Float32Array(N);
      let hi = 0;
      for (let c = 0; c < N; c++) {
        if (!dev.gr[c]) continue;
        const q = corner(fem.gNode, c), p00 = x[q[0]], p10 = x[q[1]], p11 = x[q[2]], p01 = x[q[3]];
        const ex = ((p10 + p11) - (p00 + p01)) / (2 * h), ez = ((p01 + p11) - (p00 + p10)) / (2 * h), s = sheet.sig[c] * vScale;
        jx[c] = -s * ex; jz[c] = -s * ez; val[c] = Math.hypot(jx[c], jz[c]); hi = Math.max(hi, val[c]);
      }
      return { val, jx, jz, range: [0, hi || 1], cmap: inferno, unit: 'A/m', label: '|J| (µA per µm)', fmt: (v) => `${(v).toPrecision(3)} µA/µm`, scaleOut: 1 };
    }
    if (mode === 'n') {
      let hi = 0;
      for (let c = 0; c < N; c++) if (dev.gr[c]) { val[c] = sheet.n[c] / 1e16; hi = Math.max(hi, Math.abs(val[c])); }
      hi = hi || 1;
      return { val, range: [-hi, hi], cmap: (t) => diverging(2 * t - 1), unit: '10¹² cm⁻²', label: 'n (10¹² cm⁻²)', fmt: (v) => `${v.toFixed(2)}·10¹² cm⁻²`, diverge: true };
    }
    return null;
  }

  function fieldRaster(F) {
    const W = dev.W, D = dev.D, img = new ImageData(W, D), d = img.data, [a, b] = F.range;
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const c = z * W + x, o = ((D - 1 - z) * W + x) * 4;
      let col;
      const v = F.val[c], mv = F.metalVal ? F.metalVal[c] : NaN;
      if (dev.metal[c] && Number.isFinite(mv)) { const k = F.cmap((mv - a) / (b - a)); col = [k[0] * 0.75 + 226 * 0.25, k[1] * 0.75 + 186 * 0.25, k[2] * 0.75 + 86 * 0.25]; }
      else if (dev.metal[c]) col = [226, 196, 120];
      else if (Number.isFinite(v)) col = F.cmap((v - a) / (b - a));
      else col = [236, 239, 243];
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
    }
    const off = document.createElement('canvas'); off.width = W; off.height = D; off.getContext('2d').putImageData(img, 0, 0);
    return off;
  }

  function draw() {
    const { cx, w, h, dpr } = fitCanvas(canvas);
    cx.clearRect(0, 0, w, h);
    if (!dev) { geo = null; return; }
    const fs = Math.max(10, Math.round(h / 34));
    const F = cellField();
    const legendW = fs * 10.5, axisL = fs * 3.2, right = F ? fs * 7.5 : fs * 1.2, top = fs * 1.4, bottom = fs * 3.0;
    const L = legendW + axisL, aw = w - L - right, ah = h - top - bottom;
    const sc = Math.max(0.1, Math.min(aw / dev.W, ah / dev.D));
    const ox = L + (aw - dev.W * sc) / 2, oy = top + (ah - dev.D * sc) / 2;
    geo = { ox, oy, sc, dpr, fs };
    const X = (xc) => ox + xc * sc, Y = (zc) => oy + (dev.D - zc) * sc;

    cx.imageSmoothingEnabled = false;
    if (!base) base = baseRaster();
    cx.drawImage(F ? fieldRaster(F) : base, ox, oy, dev.W * sc, dev.D * sc);
    cx.imageSmoothingEnabled = true;

    // contact areas hatched in the top view; electrode outlines always
    if (!F) hatchContacts(cx, X, Y, sc);
    outlines(cx, X, Y, sc, dpr, F);
    if (showMesh) drawMesh(cx, X, Y, sc, dpr);
    if (F && mode === 'phi') contours(cx, F, X, Y, dpr);
    if (F && mode === 'j') arrows(cx, F, X, Y, sc, dpr);

    // axes in µm
    const um = dev.h / 1000;
    cx.strokeStyle = '#9aa1ad'; cx.lineWidth = dpr; cx.strokeRect(ox, oy, dev.W * sc, dev.D * sc);
    cx.fillStyle = '#4b5563'; cx.font = `${fs * 0.85}px system-ui`;
    const tx = ticks(0, dev.W * um, Math.max(3, Math.round(dev.W * sc / (fs * 7))));
    cx.textAlign = 'center'; cx.textBaseline = 'top';
    for (const t of tx.list) { const px = ox + (t / um) * sc; cx.beginPath(); cx.moveTo(px, oy + dev.D * sc); cx.lineTo(px, oy + dev.D * sc + fs * 0.35); cx.stroke(); cx.fillText(+t.toPrecision(6), px, oy + dev.D * sc + fs * 0.45); }
    cx.fillText('x (µm)', ox + dev.W * sc / 2, oy + dev.D * sc + fs * 1.55);
    const tz = ticks(0, dev.D * um, Math.max(3, Math.round(dev.D * sc / (fs * 4))));
    cx.textAlign = 'right'; cx.textBaseline = 'middle';
    for (const t of tz.list) { const py = oy + dev.D * sc - (t / um) * sc; cx.beginPath(); cx.moveTo(ox, py); cx.lineTo(ox - fs * 0.35, py); cx.stroke(); cx.fillText(+t.toPrecision(6), ox - fs * 0.5, py); }
    cx.save(); cx.translate(ox - axisL + fs * 0.6, oy + dev.D * sc / 2); cx.rotate(-Math.PI / 2); cx.textAlign = 'center'; cx.fillText('y (µm)', 0, 0); cx.restore();

    legend(cx, F, fs, legendW);
    if (F) colorbar(cx, F, w - right + fs * 1.0, oy, fs, Math.min(ah, dev.D * sc), dpr);
    electrodeLabels(cx, X, Y, fs);
    if (bd && bd.state !== 'intact' && bd.cell >= 0) {
      // where the dielectric broke: a red star, its label beside it
      const x = X((bd.cell % dev.W) + 0.5), y = Y(((bd.cell / dev.W) | 0) + 0.5), r = fs * 0.75;
      cx.save(); cx.strokeStyle = '#dc2626'; cx.fillStyle = 'rgba(220,38,38,0.25)'; cx.lineWidth = 2 * dpr;
      cx.beginPath(); cx.arc(x, y, r * 1.4, 0, 7); cx.fill(); cx.stroke();
      cx.beginPath(); for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 4; cx.moveTo(x - r * Math.cos(a), y - r * Math.sin(a)); cx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } cx.stroke();
      cx.font = `600 ${fs * 0.8}px system-ui`; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.lineWidth = 3; cx.strokeStyle = 'rgba(255,255,255,0.9)';
      const t = bd.state === 'soft' ? 'leak (soft breakdown)' : 'breakdown (gate short)';
      cx.strokeText(t, x + r * 1.8, y); cx.fillStyle = '#b91c1c'; cx.fillText(t, x + r * 1.8, y); cx.restore();
    }
    for (const k of PROBES) if (probes[k]) needle(cx, k, probes[k], fs, dpr);
    if (placing) { cx.fillStyle = PROBE_COLORS[placing]; cx.font = `600 ${fs}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'top'; cx.fillText(`Click on an electrode to place ${placing}`, ox + dev.W * sc / 2, fs * 0.15); }
  }

  function hatchContacts(cx, X, Y, sc) {
    cx.save(); cx.beginPath();
    for (let c = 0; c < dev.N; c++) if (dev.metal[c] && dev.gr[c] && dev.topContact[c]) { const x = c % dev.W, z = (c / dev.W) | 0; cx.rect(X(x), Y(z + 1), sc + 0.5, sc + 0.5); }
    cx.clip();
    cx.strokeStyle = 'rgba(80,60,20,0.35)'; cx.lineWidth = Math.max(1, sc * 0.25);
    const step = Math.max(4, sc * 1.6), x0 = X(0), y0 = Y(dev.D), x1 = X(dev.W), y1 = Y(0);
    cx.beginPath(); for (let t = x0 - (y1 - y0); t < x1; t += step) { cx.moveTo(t, y1); cx.lineTo(t + (y1 - y0), y0); } cx.stroke();
    cx.restore();
  }

  function outlines(cx, X, Y, sc, dpr, F) {
    cx.strokeStyle = F ? 'rgba(40,30,10,0.75)' : 'rgba(120,85,10,0.9)'; cx.lineWidth = 1.2 * dpr; cx.beginPath();
    const W = dev.W, D = dev.D, e = dev.elec;
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const c = z * W + x, me = e[c];
      if (me < 0) continue;
      if (x === 0 || e[c - 1] !== me) { cx.moveTo(X(x), Y(z)); cx.lineTo(X(x), Y(z + 1)); }
      if (x === W - 1 || e[c + 1] !== me) { cx.moveTo(X(x + 1), Y(z)); cx.lineTo(X(x + 1), Y(z + 1)); }
      if (z === 0 || e[c - W] !== me) { cx.moveTo(X(x), Y(z)); cx.lineTo(X(x + 1), Y(z)); }
      if (z === D - 1 || e[c + W] !== me) { cx.moveTo(X(x), Y(z + 1)); cx.lineTo(X(x + 1), Y(z + 1)); }
    }
    cx.stroke();
    if (F) {   // graphene outline in the field views
      cx.strokeStyle = 'rgba(30,30,30,0.45)'; cx.lineWidth = dpr; cx.beginPath();
      const g = dev.gr;
      for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
        const c = z * W + x; if (!g[c]) continue;
        if (x === 0 || !g[c - 1]) { cx.moveTo(X(x), Y(z)); cx.lineTo(X(x), Y(z + 1)); }
        if (x === W - 1 || !g[c + 1]) { cx.moveTo(X(x + 1), Y(z)); cx.lineTo(X(x + 1), Y(z + 1)); }
        if (z === 0 || !g[c - W]) { cx.moveTo(X(x), Y(z)); cx.lineTo(X(x + 1), Y(z)); }
        if (z === D - 1 || !g[c + W]) { cx.moveTo(X(x), Y(z + 1)); cx.lineTo(X(x + 1), Y(z + 1)); }
      }
      cx.stroke();
    }
  }

  function drawMesh(cx, X, Y, sc, dpr) {
    if (sc < 2.5) return;
    cx.strokeStyle = 'rgba(255,255,255,0.55)'; cx.lineWidth = Math.max(0.5, dpr * 0.6); cx.beginPath();
    for (let c = 0; c < dev.N; c++) {
      if (!dev.gr[c] && !dev.metal[c]) continue;
      const x = c % dev.W, z = (c / dev.W) | 0;
      cx.rect(X(x), Y(z + 1), sc, sc);
    }
    cx.stroke();
    cx.strokeStyle = 'rgba(0,0,0,0.25)'; cx.lineWidth = Math.max(0.5, dpr * 0.4); cx.stroke();
  }

  // equipotentials by marching squares on the graphene nodes
  function contours(cx, F, X, Y, dpr) {
    const fem = field.fem, x = fem.x, NX = fem.NX, W = dev.W, D = dev.D, vs = field.vScale;
    const [a, b] = F.range, levels = 12;
    cx.strokeStyle = 'rgba(255,255,255,0.8)'; cx.lineWidth = dpr; cx.beginPath();
    const nodeV = (xx, zz) => { const i = fem.gNode[zz * NX + xx]; return i >= 0 ? x[i] * vs : NaN; };
    for (let l = 1; l < levels; l++) {
      const L = a + ((b - a) * l) / levels;
      for (let z = 0; z < D; z++) for (let xx = 0; xx < W; xx++) {
        if (!dev.gr[z * W + xx]) continue;
        const v = [nodeV(xx, z), nodeV(xx + 1, z), nodeV(xx + 1, z + 1), nodeV(xx, z + 1)];
        const P = [[xx, z], [xx + 1, z], [xx + 1, z + 1], [xx, z + 1]], pts = [];
        for (let k = 0; k < 4; k++) {
          const v0 = v[k], v1 = v[(k + 1) % 4];
          if ((v0 - L) * (v1 - L) < 0) { const t = (L - v0) / (v1 - v0), p0 = P[k], p1 = P[(k + 1) % 4]; pts.push([p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1])]); }
        }
        if (pts.length >= 2) { cx.moveTo(X(pts[0][0]), Y(pts[0][1])); cx.lineTo(X(pts[1][0]), Y(pts[1][1])); if (pts.length === 4) { cx.moveTo(X(pts[2][0]), Y(pts[2][1])); cx.lineTo(X(pts[3][0]), Y(pts[3][1])); } }
      }
    }
    cx.stroke();
  }

  function arrows(cx, F, X, Y, sc, dpr) {
    const W = dev.W, D = dev.D, step = Math.max(2, Math.round(22 * dpr / sc)), hi = F.range[1];
    cx.strokeStyle = 'rgba(255,255,255,0.9)'; cx.fillStyle = 'rgba(255,255,255,0.9)'; cx.lineWidth = 1.2 * dpr;
    for (let z = Math.floor(step / 2); z < D; z += step) for (let x = Math.floor(step / 2); x < W; x += step) {
      const c = z * W + x; if (!dev.gr[c] || !(F.val[c] > hi * 0.04)) continue;
      const len = Math.min(1, F.val[c] / hi) * step * sc * 0.8, ux = F.jx[c] / F.val[c], uz = F.jz[c] / F.val[c];
      const x0 = X(x + 0.5), y0 = Y(z + 0.5), x1 = x0 + ux * len, y1 = y0 - uz * len;
      cx.beginPath(); cx.moveTo(x0 - ux * len * 0.5, y0 + uz * len * 0.5); cx.lineTo(x1 - ux * len * 0.5, y1 + uz * len * 0.5); cx.stroke();
      const hx = x1 - ux * len * 0.5, hy = y1 + uz * len * 0.5, ah = Math.max(3 * dpr, len * 0.3), nx = -uz, ny = -ux;
      cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(hx - ux * ah + nx * ah * 0.45, hy + uz * ah + ny * ah * 0.45); cx.lineTo(hx - ux * ah - nx * ah * 0.45, hy + uz * ah - ny * ah * 0.45); cx.closePath(); cx.fill();
    }
  }

  function legend(cx, F, fs, lw) {
    const items = F ? [[[226, 196, 120], 'electrode (metal)'], [[236, 239, 243], 'no ' + dev.chName]]
      : [[[92, 94, 102], dev.chName], [[226, 186, 86], 'electrode (metal)'], [[186, 140, 44], `metal on ${dev.chName} (contact)`, true],
        ...(dev.fracTopHBN > 0 ? [[[120, 140, 175], dev.chName + ' under hBN']] : []),
        ...(dev.resistLeft.some((v) => v) ? [[[255, 170, 195], 'resist left']] : []),
        [(() => { const c = MAT_COLOR[dev.surfMat.find((m, i) => !dev.gr[i] && !dev.metal[i]) ?? M.SIO2] || [200, 210, 220]; return [c[0] * 0.55 + 115, c[1] * 0.55 + 115, c[2] * 0.55 + 115]; })(), 'substrate surface']];
    let y = geo.oy + fs * 0.3;
    cx.font = `${fs * 0.88}px system-ui`; cx.textBaseline = 'middle'; cx.textAlign = 'left';
    for (const [c, t, hatch] of items) {
      cx.fillStyle = `rgb(${c.map(Math.round).join(',')})`; cx.fillRect(fs * 0.5, y - fs * 0.45, fs * 1.1, fs * 0.9);
      if (hatch) { cx.strokeStyle = 'rgba(80,60,20,0.5)'; cx.beginPath(); for (let k = -1; k < 3; k++) { cx.moveTo(fs * 0.5 + k * fs * 0.4, y + fs * 0.45); cx.lineTo(fs * 0.5 + k * fs * 0.4 + fs * 0.9, y - fs * 0.45); } cx.save(); cx.rect(fs * 0.5, y - fs * 0.45, fs * 1.1, fs * 0.9); cx.clip(); cx.stroke(); cx.restore(); }
      cx.strokeStyle = 'rgba(0,0,0,0.25)'; cx.strokeRect(fs * 0.5, y - fs * 0.45, fs * 1.1, fs * 0.9);
      cx.fillStyle = '#374151'; const nl = wrapText(cx, t, fs * 2.0, y, lw - fs * 2.2, fs);
      y += fs * (0.55 + 0.95 * nl);
    }
    y += fs * 0.5;
    cx.font = `600 ${fs * 0.85}px system-ui`; cx.fillStyle = '#374151'; cx.fillText('Probes', fs * 0.5, y); y += fs * 1.3;
    cx.font = `${fs * 0.85}px system-ui`;
    for (const [k, t] of [['S', 'source (current in)'], ['D', 'drain (current out)'], ['V1', 'voltmeter +'], ['V2', 'voltmeter −']]) {
      cx.fillStyle = PROBE_COLORS[k]; cx.beginPath(); cx.arc(fs * 1.05, y, fs * 0.42, 0, 7); cx.fill();
      cx.fillStyle = '#374151'; cx.fillText(`${k}  ${t}`, fs * 2.0, y); y += fs * 1.3;
    }
  }
  // text in lines of at most maxW, the first line at y; returns the number of lines
  function wrapText(cx, t, x, y, maxW, fs) {
    const words = t.split(' '), lines = []; let line = '';
    for (const w of words) { const test = line ? line + ' ' + w : w; if (cx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; }
    lines.push(line);
    lines.forEach((l, i) => cx.fillText(l, x, y + i * fs * 0.95));
    return lines.length;
  }

  function colorbar(cx, F, x, y, fs, hgt, dpr) {
    const bw = fs * 0.9, n = 64, [a, b] = F.range;
    for (let i = 0; i < n; i++) { const c = F.cmap(1 - i / (n - 1)); cx.fillStyle = `rgb(${c.map(Math.round).join(',')})`; cx.fillRect(x, y + (hgt * i) / n, bw, hgt / n + 1); }
    cx.strokeStyle = '#9aa1ad'; cx.lineWidth = dpr; cx.strokeRect(x, y, bw, hgt);
    cx.fillStyle = '#374151'; cx.font = `${fs * 0.8}px system-ui`; cx.textAlign = 'left'; cx.textBaseline = 'middle';
    const conv = mode === 'j' ? 1 : 1;   // A/m equals µA/µm
    const fmtv = (v) => (mode === 'phi' ? si(v, 'V', 3) : mode === 'j' ? (v * conv).toPrecision(2) : v.toFixed(2));
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const v = a + (b - a) * t; cx.fillText(fmtv(v), x + bw + fs * 0.35, y + hgt * (1 - t)); }
    cx.save(); cx.translate(x - fs * 0.45, y + hgt / 2); cx.rotate(-Math.PI / 2); cx.textAlign = 'center'; cx.textBaseline = 'bottom';
    cx.fillText(mode === 'phi' ? 'potential φ' : mode === 'j' ? '|J| (µA/µm)' : 'n (10¹² cm⁻²)  holes − / electrons +', 0, 0); cx.restore();
  }

  function electrodeLabels(cx, X, Y, fs) {
    cx.font = `600 ${fs * 0.85}px system-ui`; cx.textBaseline = 'bottom'; cx.textAlign = 'left';
    for (const e of dev.electrodes) {
      const [x0, , , z1] = e.bb, px = X(x0), py = Y(z1 + 1) - 2;
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(255,255,255,0.9)'; cx.strokeText(e.name, px, py);
      cx.fillStyle = '#7c5a10'; cx.fillText(e.name, px, py);
    }
  }

  // a probe needle: a shank coming in from the upper left, a ball head with the label, a tip dot
  function headPos(p, fs) { const { ox, oy, sc } = geo; return { tx: ox + (p.x / dev.h) * sc, ty: oy + (dev.D - p.z / dev.h) * sc, hx: ox + (p.x / dev.h) * sc - fs * 2.2, hy: oy + (dev.D - p.z / dev.h) * sc - fs * 2.6 }; }
  function needle(cx, k, p, fs, dpr) {
    const { tx, ty, hx, hy } = headPos(p, fs), col = PROBE_COLORS[k], ok = p.e >= 0;
    cx.strokeStyle = 'rgba(30,30,30,0.85)'; cx.lineWidth = 2.2 * dpr; cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(tx, ty); cx.stroke();
    cx.strokeStyle = col; cx.lineWidth = 1.2 * dpr; cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(tx, ty); cx.stroke();
    cx.fillStyle = ok ? col : '#fff'; cx.strokeStyle = col; cx.lineWidth = 2 * dpr;
    cx.beginPath(); cx.arc(hx, hy, fs * 0.95, 0, 7); cx.fill(); cx.stroke();
    cx.fillStyle = ok ? '#fff' : col; cx.font = `700 ${fs * 0.8}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(k, hx, hy + 0.5);
    cx.fillStyle = '#111'; cx.beginPath(); cx.arc(tx, ty, Math.max(2, fs * 0.18), 0, 7); cx.fill();
  }

  function toWorld(ev) {
    const r = canvas.getBoundingClientRect(), dpr = geo.dpr;
    const px = (ev.clientX - r.left) * (canvas.width / r.width), py = (ev.clientY - r.top) * (canvas.height / r.height);
    return { px, py, x: ((px - geo.ox) / geo.sc) * dev.h, z: (dev.D - (py - geo.oy) / geo.sc) * dev.h, dpr };
  }
  function hitProbe(px, py) {
    for (const k of [...PROBES].reverse()) {
      const p = probes[k]; if (!p) continue;
      const { tx, ty, hx, hy } = headPos(p, geo.fs);
      if (Math.hypot(px - hx, py - hy) < geo.fs * 1.2 || Math.hypot(px - tx, py - ty) < geo.fs * 0.6) return k;
    }
    return null;
  }
  const inside = (w) => w.x >= 0 && w.z >= 0 && w.x <= dev.W * dev.h && w.z <= dev.D * dev.h;
  canvas.addEventListener('mousedown', (ev) => {
    if (!dev || !geo) return;
    const w = toWorld(ev);
    if (placing && inside(w)) { const k = placing; placing = null; onProbe?.(k, { x: w.x, z: w.z, e: electrodeAt(dev, w.x, w.z) }); return; }
    const k = hitProbe(w.px, w.py);
    if (k) { const p = probes[k], { tx, ty } = headPos(p, geo.fs); drag = { k, dx: tx - w.px, dy: ty - w.py }; ev.preventDefault(); }
  });
  window.addEventListener('mousemove', (ev) => {
    if (!dev || !geo) return;
    const w = toWorld(ev);
    if (drag) {
      const px = w.px + drag.dx, py = w.py + drag.dy;
      const x = ((px - geo.ox) / geo.sc) * dev.h, z = (dev.D - (py - geo.oy) / geo.sc) * dev.h;
      probes[drag.k] = { x, z, e: electrodeAt(dev, x, z) };
      draw(); return;
    }
    if ((ev.composedPath ? ev.composedPath()[0] : ev.target) !== canvas) return;
    canvas.style.cursor = placing ? 'crosshair' : hitProbe(w.px, w.py) ? 'grab' : 'default';
    if (onHover) onHover(inside(w) ? hoverInfo(w) : null);
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const k = drag.k; drag = null;
    onProbe?.(k, probes[k]);
  });
  canvas.addEventListener('mouseleave', () => onHover?.(null));

  function hoverInfo(w) {
    const x = Math.floor(w.x / dev.h), z = Math.floor(w.z / dev.h), c = z * dev.W + x;
    if (x < 0 || z < 0 || x >= dev.W || z >= dev.D) return null;
    const parts = [`(${(w.x / 1000).toFixed(2)}, ${(w.z / 1000).toFixed(2)}) µm`];
    if (dev.elec[c] >= 0) parts.push(dev.electrodes[dev.elec[c]].name + (dev.topContact[c] ? ' on ' + dev.chName : ''));
    else if (dev.gr[c]) parts.push(dev.chName);
    const F = cellField();
    if (F) { const v = Number.isFinite(F.val[c]) ? F.val[c] : F.metalVal ? F.metalVal[c] : NaN; if (Number.isFinite(v)) parts.push(F.fmt(v)); }
    return parts.join(' · ');
  }

  return {
    setDevice(d) { dev = d; base = null; probes = {}; field = null; draw(); },
    setProbes(p) { probes = { ...p }; draw(); },
    setPlacing(k) { placing = k; canvas.style.cursor = k ? 'crosshair' : 'default'; draw(); },
    get placing() { return placing; },
    setMode(m) { mode = m; draw(); },
    setField(f) { field = f; if (mode !== 'top') draw(); },
    setMesh(b) { showMesh = b; draw(); },
    setBreakdown(b) { const key = b ? `${b.state}|${b.cell}` : ''; if (key !== (bd ? `${bd.state}|${bd.cell}` : '')) { bd = b ? { ...b } : null; draw(); } },
    draw,
  };
}
