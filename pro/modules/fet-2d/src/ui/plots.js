// The transfer curve and the band diagram.

import { fitCanvas, ticks, si } from './util.js';

export const RUN_COLORS = ['#0a66ff', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#be185d', '#4d7c0f'];

function axes(cx, box, xr, yr, xl, yl, fs, dpr, fmtY = (v) => +v.toPrecision(4)) {
  const { x, y, w, h } = box;
  cx.strokeStyle = '#e5e7eb'; cx.lineWidth = dpr; cx.fillStyle = '#4b5563'; cx.font = `${fs * 0.85}px system-ui`;
  const tx = ticks(xr[0], xr[1], Math.max(3, Math.round(w / (fs * 5)))), ty = ticks(yr[0], yr[1], Math.max(3, Math.round(h / (fs * 2.8))));
  const X = (v) => x + ((v - xr[0]) / (xr[1] - xr[0])) * w, Y = (v) => y + h - ((v - yr[0]) / (yr[1] - yr[0])) * h;
  cx.textAlign = 'center'; cx.textBaseline = 'top';
  for (const t of tx.list) { const px = X(t); cx.beginPath(); cx.moveTo(px, y); cx.lineTo(px, y + h); cx.stroke(); cx.fillText(+t.toPrecision(6), px, y + h + fs * 0.35); }
  cx.textAlign = 'right'; cx.textBaseline = 'middle';
  for (const t of ty.list) { const py = Y(t); cx.beginPath(); cx.moveTo(x, py); cx.lineTo(x + w, py); cx.stroke(); cx.fillText(fmtY(t), x - fs * 0.4, py); }
  cx.strokeStyle = '#9aa1ad'; cx.strokeRect(x, y, w, h);
  cx.fillStyle = '#374151'; cx.textAlign = 'center'; cx.textBaseline = 'top'; cx.fillText(xl, x + w / 2, y + h + fs * 1.45);
  cx.save(); cx.translate(x - fs * 3.6, y + h / 2); cx.rotate(-Math.PI / 2); cx.textBaseline = 'middle'; cx.fillText(yl, 0, 0); cx.restore();
  return { X, Y };
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const pow10 = (k) => '10' + String(k).split('').map((ch) => SUP[ch] || ch).join('');

// ---------------------------------------------------------------- transfer curve
// series: [{color, pts: [{Vg, y, dir, sweep}], label}], ref: optional horizontal line {y, label};
// log: a logarithmic y axis (decades), for a transistor's subthreshold region — points ≤ 0 are left out
// data.pick = {run, i}: a picked point, ringed (its series has run, its points i). onPick({run, i}) on a click.
export function createTransferPlot(canvas, { onHover, onPick } = {}) {
  let data = { series: [], yLabel: '', ref: null, xr: null }, hover = null, map = null, live = null;
  function draw() {
    const { cx, w, h, dpr } = fitCanvas(canvas);
    cx.clearRect(0, 0, w, h);
    const fs = Math.max(10, Math.round(h / 22));
    const log = !!data.log;
    const all = data.series.flatMap((s) => s.pts).filter(ok);
    if (!all.length && !data.xr) { map = null; return; }
    let x0 = data.xr ? data.xr[0] : Math.min(...all.map((p) => p.Vg)), x1 = data.xr ? data.xr[1] : Math.max(...all.map((p) => p.Vg));
    if (all.length) { x0 = Math.min(x0, ...all.map((p) => p.Vg)); x1 = Math.max(x1, ...all.map((p) => p.Vg)); }
    if (x1 - x0 < 1e-9) { x0 -= 1; x1 += 1; }
    let y1 = all.length ? Math.max(...all.map((p) => p.y)) : 1; if (data.ref && !log) y1 = Math.max(y1, data.ref.y);
    let y0 = 0;
    if (log) {   // whole decades, at least two, at most nine below the top
      const lo = all.length ? Math.min(...all.map((p) => p.y)) : y1 / 100;
      y1 = Math.ceil(Math.log10(y1) + 0.02); y0 = Math.max(Math.floor(Math.log10(lo)), y1 - 9); if (y1 - y0 < 2) y0 = y1 - 2;
    } else y1 = y1 > 0 ? y1 * 1.08 : 1;
    const box = { x: fs * 4.6, y: fs * 0.8, w: w - fs * 5.6, h: h - fs * 3.4 };
    const A0 = axes(cx, box, [x0, x1], [y0, y1], 'gate voltage V_g (V)', data.yLabel, fs, dpr, log ? (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? pow10(Math.round(v)) : '') : undefined);
    const A = { X: A0.X, Y: log ? (v) => A0.Y(Math.log10(Math.max(v, 1e-300))) : A0.Y };
    map = { ...A, box };
    if (data.ref && !log) { cx.strokeStyle = '#9ca3af'; cx.setLineDash([3 * dpr, 4 * dpr]); cx.beginPath(); cx.moveTo(box.x, A.Y(data.ref.y)); cx.lineTo(box.x + box.w, A.Y(data.ref.y)); cx.stroke(); cx.setLineDash([]); cx.fillStyle = '#6b7280'; cx.textAlign = 'right'; cx.textBaseline = 'bottom'; cx.fillText(data.ref.label, box.x + box.w - fs * 0.3, A.Y(data.ref.y) - 2); }
    cx.save(); cx.beginPath(); cx.rect(box.x, box.y, box.w, box.h); cx.clip();
    for (const s of data.series) {
      cx.strokeStyle = s.color; cx.lineWidth = 1.6 * dpr;
      // one polyline per leg (sweep, direction), forward solid and backward dashed
      let prev = null;
      for (const p of s.pts) {
        if (!ok(p)) { prev = null; continue; }
        if (prev && (prev.dir !== p.dir || prev.sweep !== p.sweep)) prev = null;
        if (prev) { cx.setLineDash(p.dir < 0 ? [5 * dpr, 4 * dpr] : []); cx.globalAlpha = s.faded ? 0.35 : 1; cx.beginPath(); cx.moveTo(A.X(prev.Vg), A.Y(prev.y)); cx.lineTo(A.X(p.Vg), A.Y(p.y)); cx.stroke(); }
        prev = p;
      }
      cx.setLineDash([]); cx.globalAlpha = 1;
      if (s.single) for (const p of s.pts) { if (!ok(p)) continue; cx.fillStyle = s.color; cx.beginPath(); cx.arc(A.X(p.Vg), A.Y(p.y), 3.2 * dpr, 0, 7); cx.fill(); }
    }
    const pk = data.pick && data.series.find((s) => s.run === data.pick.run)?.pts.find((p) => p.i === data.pick.i);
    if (pk && ok(pk)) {
      const px = A.X(pk.Vg), py = A.Y(pk.y);
      cx.strokeStyle = 'rgba(17,24,39,0.45)'; cx.lineWidth = dpr; cx.setLineDash([2 * dpr, 3 * dpr]);
      cx.beginPath(); cx.moveTo(px, box.y); cx.lineTo(px, box.y + box.h); cx.stroke(); cx.setLineDash([]);
      cx.strokeStyle = '#111827'; cx.lineWidth = 2 * dpr; cx.beginPath(); cx.arc(px, py, 6.5 * dpr, 0, 7); cx.stroke();
    }
    if (live && Number.isFinite(live.y)) { cx.fillStyle = live.color; cx.strokeStyle = '#fff'; cx.lineWidth = 2 * dpr; cx.beginPath(); cx.arc(A.X(live.Vg), A.Y(live.y), 4.5 * dpr, 0, 7); cx.fill(); cx.stroke(); }
    cx.restore();
    if (hover) {
      cx.strokeStyle = 'rgba(0,0,0,0.35)'; cx.lineWidth = dpr; cx.setLineDash([2 * dpr, 3 * dpr]);
      cx.beginPath(); cx.moveTo(A.X(hover.Vg), box.y); cx.lineTo(A.X(hover.Vg), box.y + box.h); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = hover.color; cx.beginPath(); cx.arc(A.X(hover.Vg), A.Y(hover.y), 4 * dpr, 0, 7); cx.fill();
      const t = hover.text; cx.font = `${fs * 0.85}px system-ui`; const tw = cx.measureText(t).width + fs;
      let tx = A.X(hover.Vg) + fs * 0.6; if (tx + tw > box.x + box.w) tx = A.X(hover.Vg) - tw - fs * 0.6;
      cx.fillStyle = 'rgba(255,255,255,0.94)'; cx.fillRect(tx, box.y + fs * 0.3, tw, fs * 1.5); cx.strokeStyle = '#d1d5db'; cx.strokeRect(tx, box.y + fs * 0.3, tw, fs * 1.5);
      cx.fillStyle = '#111'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(t, tx + fs * 0.5, box.y + fs * 1.05);
    }
  }
  function ok(p) { return Number.isFinite(p.y) && (!data.log || p.y > 0); }
  function nearest(ev) {
    if (!map) return null;
    const r = canvas.getBoundingClientRect(), px = (ev.clientX - r.left) * (canvas.width / r.width), py = (ev.clientY - r.top) * (canvas.height / r.height);
    let best = null, bd = Infinity;
    for (const s of data.series) for (const p of s.pts) { if (!ok(p)) continue; const d = Math.hypot(map.X(p.Vg) - px, map.Y(p.y) - py); if (d < bd) { bd = d; best = { ...p, color: s.color, label: s.label, run: s.run }; } }
    return best && bd < 40 ? best : null;
  }
  canvas.addEventListener('mousemove', (ev) => {
    const best = nearest(ev);
    hover = best ? { ...best, text: `${best.label} · V_g = ${best.Vg.toFixed(2)} V · ${data.fmt ? data.fmt(best.y) : best.y.toPrecision(4)}${best.dir < 0 ? ' (backward)' : ''}${onPick ? ' · click: its maps' : ''}` } : null;
    canvas.style.cursor = best && onPick ? 'pointer' : '';
    draw(); onHover?.(hover);
  });
  canvas.addEventListener('click', (ev) => { const best = nearest(ev); if (best && onPick) onPick({ run: best.run, i: best.i }); });
  canvas.addEventListener('mouseleave', () => { hover = null; draw(); });
  // where a point is drawn, in client pixels (for tests): {x, y} or null
  function locate(run, i) {
    const p = map && data.series.find((s) => s.run === run)?.pts.find((q) => q.i === i);
    if (!p || !ok(p)) return null;
    const r = canvas.getBoundingClientRect(), k = r.width / canvas.width;
    return { x: r.left + map.X(p.Vg) * k, y: r.top + map.Y(p.y) * k };
  }
  return { set(d) { data = d; draw(); }, setLive(l) { live = l; }, draw, locate };
}

// ---------------------------------------------------------------- bands
// state: {EF (eV), ePud (eV), n (m⁻²), Vg, traces: [{color, pts:[{Vg, EF, dir, sweep}]}], ideal: fn(Vg)→EF, xr}
// graphene: the Dirac cone, E_F from the Dirac point. kind 'tmd' (+ eg, the gap in eV): a semiconductor's
// conduction and valence bands, E_F from the conduction-band edge E_c.
export function createBandPlot(canvas) {
  let st = null;
  function drawTmd(cx, w, h, dpr) {
    const fs = Math.max(10, Math.round(h / 22)), EF = st.EF ?? 0, eg = st.eg || 1.8;
    const Etop = 0.45, Ebot = -(eg + 0.35);
    // --- left: the two bands around the gap
    const cw = Math.min(w * 0.36, h * 0.9), box = { x: fs * 3.4, y: fs * 1.2, w: cw - fs * 3.4, h: h - fs * 3.6 };
    const Y = (E) => box.y + ((Etop - E) / (Etop - Ebot)) * box.h, cxm = box.x + box.w / 2, kx = box.w / 2;
    const half = (dE) => kx * 0.85 * Math.sqrt(Math.max(0, dE) / Etop);     // parabola: E − E_c = a·k²
    cx.save(); cx.beginPath(); cx.rect(box.x, box.y, box.w, box.h); cx.clip();
    const fillBand = (lo, hi, edge, sign, color) => {   // states between energies lo..hi inside the band whose edge is at `edge`
      if (hi <= lo) return;
      cx.fillStyle = color; cx.beginPath(); const N = 40;
      for (let i = 0; i <= N; i++) { const E = lo + ((hi - lo) * i) / N; cx.lineTo(cxm + half(sign * (E - edge)), Y(E)); }
      for (let i = N; i >= 0; i--) { const E = lo + ((hi - lo) * i) / N; cx.lineTo(cxm - half(sign * (E - edge)), Y(E)); }
      cx.closePath(); cx.fill();
    };
    fillBand(Ebot, -eg, -eg, -1, 'rgba(37,99,235,0.55)');                // the full valence band
    if (EF > 0) fillBand(0, Math.min(EF, Etop), 0, 1, 'rgba(37,99,235,0.55)');   // electrons in the conduction band
    cx.fillStyle = 'rgba(107,114,128,0.10)'; cx.fillRect(box.x, Y(0), box.w, Y(-eg) - Y(0));   // the gap
    cx.strokeStyle = '#111'; cx.lineWidth = 1.6 * dpr; cx.beginPath();
    for (let i = 0; i <= 60; i++) { const k = -1 + (2 * i) / 60, E = Etop * (k / 0.85) ** 2; i ? cx.lineTo(cxm + k * kx, Y(E)) : cx.moveTo(cxm + k * kx, Y(E)); }
    for (let i = 0; i <= 60; i++) { const k = -1 + (2 * i) / 60, E = -eg - Etop * (k / 0.85) ** 2; i ? cx.lineTo(cxm + k * kx, Y(E)) : cx.moveTo(cxm + k * kx, Y(E)); }
    cx.stroke();
    cx.strokeStyle = '#dc2626'; cx.setLineDash([5 * dpr, 3 * dpr]); cx.beginPath(); cx.moveTo(box.x, Y(EF)); cx.lineTo(box.x + box.w, Y(EF)); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = '#6b7280'; cx.font = `${fs * 0.75}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText(`gap ≈ ${eg} eV`, cxm, Y(-eg * 0.62));
    cx.textAlign = 'right'; cx.textBaseline = 'bottom'; cx.fillText('E_c', box.x + box.w - fs * 0.2, Y(0) - 1); cx.textBaseline = 'top'; cx.fillText('E_v', box.x + box.w - fs * 0.2, Y(-eg) + 1);
    cx.restore();
    cx.strokeStyle = '#9aa1ad'; cx.lineWidth = dpr; cx.strokeRect(box.x, box.y, box.w, box.h);
    cx.fillStyle = '#4b5563'; cx.font = `${fs * 0.85}px system-ui`; cx.textAlign = 'right'; cx.textBaseline = 'middle';
    for (const t of ticks(Ebot, Etop, 6).list) cx.fillText((Math.abs(t) < 1e-9 ? 0 : t).toFixed(1), box.x - fs * 0.35, Y(t));
    cx.save(); cx.translate(box.x - fs * 2.6, box.y + box.h / 2); cx.rotate(-Math.PI / 2); cx.textAlign = 'center'; cx.fillText('E − E_c (eV)', 0, 0); cx.restore();
    cx.textAlign = 'center'; cx.textBaseline = 'top'; cx.fillText('k', cxm, box.y + box.h + fs * 0.3);
    cx.font = `600 ${fs * 0.85}px system-ui`; cx.fillStyle = '#dc2626'; cx.textAlign = 'left'; cx.textBaseline = 'bottom';
    cx.fillText(`E_F − E_c = ${EF >= 0 ? '+' : '−'}${Math.abs(EF).toFixed(3)} eV`, box.x + fs * 0.2, box.y - 2);
    cx.fillStyle = '#374151'; cx.font = `${fs * 0.8}px system-ui`; cx.textBaseline = 'top';
    const n = st.n, nc = n / 1e4;
    cx.fillText(n == null ? '' : `electrons ${nc >= 1e10 ? (nc / 1e12).toFixed(nc >= 1e11 ? 2 : 3) + '·10¹² cm⁻²' : (nc >= 1e5 ? '10^' + Math.log10(nc).toFixed(1) + ' cm⁻²' : 'none (off)')}`, box.x, box.y + box.h + fs * 1.4);

    // --- right: E_F − E_c against V_g
    const rb = { x: cw + fs * 4.0, y: fs * 1.2, w: w - cw - fs * 5.0, h: h - fs * 3.6 };
    if (rb.w < fs * 6) return;
    const xr = st.xr || [-30, 30];
    let lo = Math.min(-0.3, EF); for (const t of st.traces || []) for (const p of t.pts) if (Number.isFinite(p.EF)) lo = Math.min(lo, p.EF);
    const yr = [Math.max(-eg, Math.floor(lo * 10 - 0.5) / 10), 0.2];
    const A = axes(cx, rb, xr, yr, 'V_g (V)', 'E_F − E_c (eV)', fs, dpr, (v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(1));
    cx.save(); cx.beginPath(); cx.rect(rb.x, rb.y, rb.w, rb.h); cx.clip();
    cx.strokeStyle = '#6b7280'; cx.lineWidth = dpr; cx.beginPath(); cx.moveTo(rb.x, A.Y(0)); cx.lineTo(rb.x + rb.w, A.Y(0)); cx.stroke();
    cx.fillStyle = '#6b7280'; cx.font = `${fs * 0.75}px system-ui`; cx.textAlign = 'left'; cx.textBaseline = 'bottom'; cx.fillText('conduction-band edge', rb.x + fs * 0.3, A.Y(0) - 2);
    if (st.ideal) { cx.strokeStyle = '#9ca3af'; cx.setLineDash([4 * dpr, 4 * dpr]); cx.lineWidth = 1.3 * dpr; cx.beginPath(); for (let i = 0; i <= 100; i++) { const v = xr[0] + ((xr[1] - xr[0]) * i) / 100; const e = st.ideal(v); i ? cx.lineTo(A.X(v), A.Y(e)) : cx.moveTo(A.X(v), A.Y(e)); } cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = '#9ca3af'; cx.textAlign = 'left'; cx.textBaseline = 'top'; cx.fillText('no donors, no traps', rb.x + fs * 0.3, rb.y + rb.h - fs * 1.1); }
    for (const t of st.traces || []) {
      cx.strokeStyle = t.color; cx.lineWidth = 1.6 * dpr; let prev = null;
      for (const p of t.pts) { if (prev && (prev.dir !== p.dir || prev.sweep !== p.sweep)) prev = null; if (prev) { cx.setLineDash(p.dir < 0 ? [5 * dpr, 4 * dpr] : []); cx.beginPath(); cx.moveTo(A.X(prev.Vg), A.Y(prev.EF)); cx.lineTo(A.X(p.Vg), A.Y(p.EF)); cx.stroke(); } prev = p; }
      cx.setLineDash([]);
    }
    if (st.Vg != null) { cx.fillStyle = '#dc2626'; cx.strokeStyle = '#fff'; cx.lineWidth = 2 * dpr; cx.beginPath(); cx.arc(A.X(st.Vg), A.Y(EF), 4.5 * dpr, 0, 7); cx.fill(); cx.stroke(); }
    cx.restore();
  }
  function draw() {
    const { cx, w, h, dpr } = fitCanvas(canvas);
    cx.clearRect(0, 0, w, h);
    if (!st) return;
    if (st.kind === 'tmd') { drawTmd(cx, w, h, dpr); return; }
    const fs = Math.max(10, Math.round(h / 22));
    const Emax = Math.max(0.3, Math.min(0.6, Math.abs(st.EF || 0) * 1.4 + 0.05));
    // --- left: the Dirac cone
    const cw = Math.min(w * 0.36, h * 0.9), box = { x: fs * 3.4, y: fs * 1.2, w: cw - fs * 3.4, h: h - fs * 3.6 };
    const Y = (E) => box.y + box.h / 2 - (E / Emax) * (box.h / 2), cxm = box.x + box.w / 2, kx = box.w / 2;
    // filled states: valence band (below −|k|) up to min(EF, 0); conduction band from 0 up to EF
    const EF = st.EF ?? 0;
    cx.save(); cx.beginPath(); cx.rect(box.x, box.y, box.w, box.h); cx.clip();
    const fillCone = (lo, hi, color) => {
      if (hi <= lo) return;
      cx.fillStyle = color; cx.beginPath();
      // the region between E = lo and E = hi that lies outside the cone (|E| ≥ ħv|k|): drawn as the cone's interior band
      const N = 40;
      for (let i = 0; i <= N; i++) { const E = lo + ((hi - lo) * i) / N, half = (Math.abs(E) / Emax) * kx; cx.lineTo(cxm + half, Y(E)); }
      for (let i = N; i >= 0; i--) { const E = lo + ((hi - lo) * i) / N, half = (Math.abs(E) / Emax) * kx; cx.lineTo(cxm - half, Y(E)); }
      cx.closePath(); cx.fill();
    };
    fillCone(-Emax, Math.min(EF, 0), 'rgba(37,99,235,0.55)');            // filled valence states
    if (EF < 0) fillCone(EF, 0, 'rgba(220,38,38,0.18)');                 // empty valence states: holes
    if (EF > 0) fillCone(0, EF, 'rgba(37,99,235,0.55)');                 // electrons in the conduction band
    // puddle band
    if (st.ePud) { cx.fillStyle = 'rgba(107,114,128,0.18)'; cx.fillRect(box.x, Y(st.ePud), box.w, Y(-st.ePud) - Y(st.ePud)); }
    cx.strokeStyle = '#111'; cx.lineWidth = 1.6 * dpr; cx.beginPath();
    cx.moveTo(cxm - kx, Y(Emax)); cx.lineTo(cxm, Y(0)); cx.lineTo(cxm + kx, Y(Emax));
    cx.moveTo(cxm - kx, Y(-Emax)); cx.lineTo(cxm, Y(0)); cx.lineTo(cxm + kx, Y(-Emax)); cx.stroke();
    cx.strokeStyle = '#dc2626'; cx.setLineDash([5 * dpr, 3 * dpr]); cx.lineWidth = 1.6 * dpr; cx.beginPath(); cx.moveTo(box.x, Y(EF)); cx.lineTo(box.x + box.w, Y(EF)); cx.stroke(); cx.setLineDash([]);
    cx.restore();
    cx.strokeStyle = '#9aa1ad'; cx.lineWidth = dpr; cx.strokeRect(box.x, box.y, box.w, box.h);
    cx.fillStyle = '#4b5563'; cx.font = `${fs * 0.85}px system-ui`; cx.textAlign = 'right'; cx.textBaseline = 'middle';
    const et = ticks(-Emax, Emax, 6), dec = et.step < 0.1 ? 2 : 1;
    for (const t of et.list) cx.fillText((Math.abs(t) < 1e-9 ? 0 : t).toFixed(dec), box.x - fs * 0.35, Y(t));
    cx.save(); cx.translate(box.x - fs * 2.6, box.y + box.h / 2); cx.rotate(-Math.PI / 2); cx.textAlign = 'center'; cx.fillText('E (eV)', 0, 0); cx.restore();
    cx.textAlign = 'center'; cx.textBaseline = 'top'; cx.fillText('k', cxm, box.y + box.h + fs * 0.3);
    cx.font = `600 ${fs * 0.85}px system-ui`; cx.fillStyle = '#dc2626'; cx.textAlign = 'left'; cx.textBaseline = 'bottom';
    cx.fillText(`E_F = ${EF >= 0 ? '+' : '−'}${Math.abs(EF).toFixed(3)} eV`, box.x + fs * 0.2, box.y - 2 + (Y(EF) < box.y + fs * 1.5 ? fs * 1.5 : 0));
    cx.fillStyle = '#374151'; cx.font = `${fs * 0.8}px system-ui`; cx.textBaseline = 'top';
    cx.fillText(st.n == null ? '' : `${st.n >= 0 ? 'electrons' : 'holes'} ${(Math.abs(st.n) / 1e16).toFixed(2)}·10¹² cm⁻²`, box.x, box.y + box.h + fs * 1.4);

    // --- right: E_F against V_g
    const rb = { x: cw + fs * 4.0, y: fs * 1.2, w: w - cw - fs * 5.0, h: h - fs * 3.6 };
    if (rb.w < fs * 6) return;
    const xr = st.xr || [-30, 30];
    const A = axes(cx, rb, xr, [-Emax, Emax], 'V_g (V)', 'E_F (eV)', fs, dpr, (v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(ticks(-Emax, Emax, Math.max(3, Math.round(rb.h / (fs * 2.8)))).step < 0.1 ? 2 : 1));
    cx.save(); cx.beginPath(); cx.rect(rb.x, rb.y, rb.w, rb.h); cx.clip();
    cx.strokeStyle = '#6b7280'; cx.lineWidth = dpr; cx.beginPath(); cx.moveTo(rb.x, A.Y(0)); cx.lineTo(rb.x + rb.w, A.Y(0)); cx.stroke();
    cx.fillStyle = '#6b7280'; cx.font = `${fs * 0.75}px system-ui`; cx.textAlign = 'left'; cx.textBaseline = 'bottom'; cx.fillText('Dirac point', rb.x + fs * 0.3, A.Y(0) - 2);
    if (st.ideal) { cx.strokeStyle = '#9ca3af'; cx.setLineDash([4 * dpr, 4 * dpr]); cx.lineWidth = 1.3 * dpr; cx.beginPath(); for (let i = 0; i <= 100; i++) { const v = xr[0] + ((xr[1] - xr[0]) * i) / 100; const e = st.ideal(v); i ? cx.lineTo(A.X(v), A.Y(e)) : cx.moveTo(A.X(v), A.Y(e)); } cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = '#9ca3af'; cx.textAlign = 'right'; cx.textBaseline = 'top'; cx.fillText('undoped, no traps', rb.x + rb.w - fs * 0.3, A.Y(st.ideal(xr[1])) + 3); }
    for (const t of st.traces || []) {
      cx.strokeStyle = t.color; cx.lineWidth = 1.6 * dpr; let prev = null;
      for (const p of t.pts) { if (prev && (prev.dir !== p.dir || prev.sweep !== p.sweep)) prev = null; if (prev) { cx.setLineDash(p.dir < 0 ? [5 * dpr, 4 * dpr] : []); cx.beginPath(); cx.moveTo(A.X(prev.Vg), A.Y(prev.EF)); cx.lineTo(A.X(p.Vg), A.Y(p.EF)); cx.stroke(); } prev = p; }
      cx.setLineDash([]);
    }
    if (st.Vg != null) { cx.fillStyle = '#dc2626'; cx.strokeStyle = '#fff'; cx.lineWidth = 2 * dpr; cx.beginPath(); cx.arc(A.X(st.Vg), A.Y(EF), 4.5 * dpr, 0, 7); cx.fill(); cx.stroke(); }
    cx.restore();
  }
  return { set(s) { st = s; draw(); }, draw };
}

export { si };
