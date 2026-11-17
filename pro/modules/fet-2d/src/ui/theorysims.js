// Small simulations inside the theory window (theory.js places <div class="thsim" data-sim="…">):
//   drude       carriers scattering at random times, pushed by a field: the drift velocity is a·τ
//   crossover   a two-terminal channel with fixed scatterers; their number sets the mean free path, from
//               far below the channel length (diffusive) to far above it (ballistic); the transmission is counted
//   hallbar     a toy of the TranSim trajectories: ballistic carriers in a Hall bar, bent by a magnetic field
//   traps       the gate voltage on a slider, traps that fill and empty slowly, the effective gate voltage
// They are illustrations in arbitrary units, not the model of the device: each says what it shows.
// mountTheorySims(modal, isOpen, {tmd}) starts them; they run only while the window is open and only the
// ones in view.

const INK = '#111827', BLUE = '#2563eb', RED = '#dc2626', GREY = '#9ca3af', GOLD = '#d4a017', GREEN = '#16a34a', ORANGE = '#ea580c';
const TAU = Math.PI * 2;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// a canvas with logical size w × h (drawing code uses those units), fitted to the element's width
function stage(el, w, h) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `display:block;width:100%;aspect-ratio:${w}/${h};border:1px solid #e5e7eb;border-radius:8px;background:#fff;`;
  el.querySelector('.thsim-view').appendChild(canvas);
  const cx = canvas.getContext('2d');
  const fit = () => { const dpr = Math.min(window.devicePixelRatio || 1, 2), pw = Math.max(50, Math.round(canvas.clientWidth * dpr)), ph = Math.round((pw * h) / w); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; } cx.setTransform(pw / w, 0, 0, pw / w, 0, 0); };
  return { canvas, cx, fit, w, h };
}
const slider = (el, name) => el.querySelector(`[data-in="${name}"]`);
const out = (el, name, text) => { const o = el.querySelector(`[data-out="${name}"]`); if (o && o.textContent !== text) o.textContent = text; };
function label(cx, x, y, text, o = {}) { cx.font = `${o.bold ? '600 ' : ''}${o.size || 12}px system-ui, sans-serif`; cx.fillStyle = o.color || '#374151'; cx.textAlign = o.align || 'left'; cx.textBaseline = o.base || 'alphabetic'; cx.fillText(text, x, y); }
function arrow(cx, x0, y0, x1, y1, color, wd = 2) {
  const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0); if (L < 3) return;
  cx.strokeStyle = color; cx.fillStyle = color; cx.lineWidth = wd; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
  cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x1 - 8 * Math.cos(a - 0.4), y1 - 8 * Math.sin(a - 0.4)); cx.lineTo(x1 - 8 * Math.cos(a + 0.4), y1 - 8 * Math.sin(a + 0.4)); cx.closePath(); cx.fill();
}

// ------------------------------------------------------------------ 1. Drude
function drude(el) {
  const S = stage(el, 640, 210), { cx } = S, W = 640, H = 210, N = 46, V0 = 85, rnd = rng(11);
  const P = Array.from({ length: N }, () => { const a = rnd() * TAU; return { x: rnd() * W, y: rnd() * H, vx: V0 * Math.cos(a), vy: V0 * Math.sin(a), tl: 0, trail: [], flash: 0 }; });
  let tau = 1, acc = 0, vAvg = 0;
  const next = () => -Math.log(1 - rnd()) * tau;
  for (const p of P) p.tl = next();
  return {
    canvas: S.canvas,
    step(dt) {
      const t2 = +slider(el, 'tau').value, a2 = +slider(el, 'field').value * 90;
      if (t2 !== tau) { tau = t2; for (const p of P) p.tl = Math.min(p.tl, next()); }
      acc = a2;
      let sum = 0;
      for (const p of P) {
        p.vx += acc * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.tl -= dt; p.flash = Math.max(0, p.flash - dt * 3);
        if (p.tl <= 0) { const a = rnd() * TAU; p.vx = V0 * Math.cos(a); p.vy = V0 * Math.sin(a); p.tl = next(); p.flash = 1; }   // a collision: the direction is random again, the gained drift is lost
        if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) { p.x = (p.x + W) % W; p.y = (p.y + H) % H; p.trail.length = 0; }
        p.trail.push(p.x, p.y); if (p.trail.length > 44) p.trail.splice(0, 2);
        sum += p.vx;
      }
      vAvg += (sum / N - vAvg) * Math.min(1, dt / 2.5);
      out(el, 'tau', `${tau.toFixed(1)}`); out(el, 'field', acc === 0 ? 'no field' : `${acc > 0 ? '→' : '←'} ${Math.abs(acc / 90).toFixed(2)}`);
    },
    draw() {
      S.fit(); cx.clearRect(0, 0, W, H);
      for (const p of P) {
        cx.strokeStyle = 'rgba(37,99,235,0.28)'; cx.lineWidth = 1.2; cx.beginPath(); for (let i = 0; i < p.trail.length; i += 2) i ? cx.lineTo(p.trail[i], p.trail[i + 1]) : cx.moveTo(p.trail[i], p.trail[i + 1]); cx.stroke();
        if (p.flash > 0) { cx.strokeStyle = `rgba(220,38,38,${p.flash})`; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(p.x, p.y, 4 + 9 * (1 - p.flash), 0, TAU); cx.stroke(); }
        cx.fillStyle = BLUE; cx.beginPath(); cx.arc(p.x, p.y, 3, 0, TAU); cx.fill();
      }
      // the force, the measured drift and Drude's prediction a·τ
      const x0 = 320, y0 = 20, k = 0.9, pred = acc * tau;
      cx.fillStyle = 'rgba(255,255,255,0.88)'; cx.fillRect(170, 4, 300, 62);
      label(cx, 180, 22, 'force on the electrons', { size: 11 }); arrow(cx, x0, y0 - 4, x0 + acc * 0.9, y0 - 4, GREY, 2.5);
      label(cx, 180, 40, 'drift, measured', { size: 11, color: BLUE }); arrow(cx, x0, y0 + 14, x0 + vAvg * k, y0 + 14, BLUE, 2.5);
      label(cx, 180, 58, 'drift, Drude: a·τ', { size: 11, color: RED }); arrow(cx, x0, y0 + 32, x0 + pred * k, y0 + 32, RED, 2.5);
      cx.strokeStyle = '#d1d5db'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x0, 8); cx.lineTo(x0, 62); cx.stroke();
    },
  };
}

// ------------------------------------------------------------------ billiard shared by 2 and 3
// fixed discs (radius A) scatter specularly; transport cross-section of a hard disc in 2D is 8A/3
const A = 2.6;
function scatter(p, D) {
  for (let i = 0; i < D.length; i += 2) {
    const dx = p.x - D[i], dy = p.y - D[i + 1], d2 = dx * dx + dy * dy;
    if (d2 < A * A) { const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d, vn = p.vx * nx + p.vy * ny; if (vn < 0) { p.vx -= 2 * vn * nx; p.vy -= 2 * vn * ny; p.hit = 1; } p.x = D[i] + nx * A; p.y = D[i + 1] + ny * A; }
  }
}

// ------------------------------------------------------------------ 2. diffusive → ballistic
function crossover(el) {
  const S = stage(el, 640, 312), { cx } = S, X0 = 60, L = 520, Y0 = 16, Wc = 130, V = 190, N = 70, rnd = rng(5);
  let D = [], lmfp = 0, sv = null, nT = 0, nR = 0, settle = 0;
  const P = [];
  const spawn = (p) => { const ph = Math.asin(2 * rnd() - 1); p.x = 0.5; p.y = rnd() * Wc; p.vx = V * Math.cos(ph); p.vy = V * Math.sin(ph); p.trail = []; p.hit = 0; return p; };
  for (let i = 0; i < N; i++) { const p = spawn({}); p.x = rnd() * L; P.push(p); }
  const setL = (v) => {            // v = log10(l / L)
    sv = v; lmfp = L * 10 ** v;
    const n = Math.min(2600, Math.round((Wc * L) / (lmfp * (8 * A / 3)))), r2 = rng(77);
    D = []; for (let i = 0; i < n; i++) D.push(4 + r2() * (L - 8), r2() * Wc);
    nT = 0; nR = 0; settle = 2.5;      // carriers still on their way under the old setting are not counted
  };
  return {
    canvas: S.canvas,
    step(dt) {
      const v = +slider(el, 'mfp').value; if (v !== sv) setL(v);
      const sub = Math.max(2, Math.ceil((V * dt) / 1.1)), h = dt / sub;     // steps well below the scatterers' radius, whatever the frame rate
      settle -= dt;
      for (const p of P) {
        for (let k = 0; k < sub; k++) {
          p.x += p.vx * h; p.y += p.vy * h;
          if (p.y < 0) { p.y = -p.y; p.vy = -p.vy; } else if (p.y > Wc) { p.y = 2 * Wc - p.y; p.vy = -p.vy; }
          scatter(p, D);
          if (p.x <= 0) { if (settle < 0 && p.counted) nR++; spawn(p); p.counted = settle < 0; break; }
          if (p.x >= L) { if (settle < 0 && p.counted) nT++; spawn(p); p.counted = settle < 0; break; }
        }
        p.trail.push(p.x, p.y); if (p.trail.length > 36) p.trail.splice(0, 2);
      }
      const r = lmfp / L;
      out(el, 'mfp', r >= 1 ? `${r.toFixed(r >= 10 ? 0 : 1)} × the channel length` : `1/${(1 / r).toFixed(r < 0.1 ? 0 : 1)} of the channel length`);
      out(el, 'regime', r > 3 ? 'ballistic: most carriers cross without a collision' : r < 0.2 ? 'diffusive: many collisions on the way, most carriers turn back' : 'in between: a few collisions on the way');
      const T = nT + nR > 40 ? nT / (nT + nR) : NaN, Tth = (Math.PI / 2) * lmfp / ((Math.PI / 2) * lmfp + L);
      out(el, 'T', Number.isFinite(T) ? `${(100 * T).toFixed(0)} % reach the drain (theory ≈ ${(100 * Tth).toFixed(0)} %)` : 'counting…');
      this.T = T; this.Tth = Tth;
    },
    draw() {
      S.fit(); cx.clearRect(0, 0, 640, 312);
      cx.fillStyle = '#f8fafc'; cx.fillRect(X0, Y0, L, Wc); cx.strokeStyle = '#94a3b8'; cx.lineWidth = 1; cx.strokeRect(X0, Y0, L, Wc);
      cx.fillStyle = GOLD; cx.fillRect(X0 - 34, Y0, 34, Wc); cx.fillRect(X0 + L, Y0, 34, Wc);
      label(cx, X0 - 17, Y0 + Wc / 2 + 5, 'S', { align: 'center', bold: true, size: 15, color: INK }); label(cx, X0 + L + 17, Y0 + Wc / 2 + 5, 'D', { align: 'center', bold: true, size: 15, color: INK });
      cx.save(); cx.beginPath(); cx.rect(X0, Y0, L, Wc); cx.clip(); cx.translate(X0, Y0);
      cx.fillStyle = '#6b7280'; for (let i = 0; i < D.length; i += 2) { cx.beginPath(); cx.arc(D[i], D[i + 1], A, 0, TAU); cx.fill(); }
      for (const p of P) {
        cx.strokeStyle = 'rgba(37,99,235,0.3)'; cx.lineWidth = 1.2; cx.beginPath(); for (let i = 0; i < p.trail.length; i += 2) i ? cx.lineTo(p.trail[i], p.trail[i + 1]) : cx.moveTo(p.trail[i], p.trail[i + 1]); cx.stroke();
        cx.fillStyle = BLUE; cx.beginPath(); cx.arc(p.x, p.y, 2.6, 0, TAU); cx.fill();
      }
      cx.restore();
      // R / R_ballistic = 1 + L / ((π/2)·ℓ) against ℓ/L (logarithmic), on a linear axis from zero, with its two
      // limits and the counted point
      const gx = X0, gy = Y0 + Wc + 26, gw = L, gh = 118, RMAX = 9, lx = (r) => gx + ((Math.log10(r) + 1.3) / 2.6) * gw, ry = (R) => gy + gh - (Math.min(R, RMAX * 1.05) / RMAX) * gh;
      const Rdiff = (r) => 1 / ((Math.PI / 2) * r);
      cx.save(); cx.beginPath(); cx.rect(gx, gy - 1, gw, gh + 2); cx.clip();
      for (const [r] of [[0.1], [1], [10]]) { cx.strokeStyle = '#eef0f3'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(lx(r), gy); cx.lineTo(lx(r), gy + gh); cx.stroke(); }
      const curve = (f, col, dash, wd) => { cx.strokeStyle = col; cx.lineWidth = wd; cx.setLineDash(dash); cx.beginPath(); for (let i = 0; i <= 80; i++) { const r = 10 ** (-1.3 + (2.6 * i) / 80); i ? cx.lineTo(lx(r), ry(f(r))) : cx.moveTo(lx(r), ry(f(r))); } cx.stroke(); cx.setLineDash([]); };
      curve(() => 1, GREEN, [6, 4], 1.6);                         // ballistic limit
      curve(Rdiff, BLUE, [6, 4], 1.6);                            // diffusive limit
      curve((r) => 1 + Rdiff(r), RED, [], 2.2);                   // their sum
      cx.restore();
      cx.strokeStyle = '#9aa1ad'; cx.lineWidth = 1; cx.strokeRect(gx, gy, gw, gh);
      for (const R of [0, 1, 5]) { label(cx, gx - 5, ry(R) + 4, String(R), { align: 'right', size: 10 }); cx.strokeStyle = '#9aa1ad'; cx.beginPath(); cx.moveTo(gx - 3, ry(R)); cx.lineTo(gx, ry(R)); cx.stroke(); }
      cx.save(); cx.translate(gx - 34, gy + gh / 2); cx.rotate(-Math.PI / 2); label(cx, 0, 0, 'R / R ballistic', { align: 'center', size: 11 }); cx.restore();
      for (const [r, t] of [[0.1, 'ℓ = L / 10'], [1, 'ℓ = L'], [10, 'ℓ = 10 L']]) label(cx, lx(r), gy + gh + 14, t, { align: 'center', size: 11 });
      label(cx, lx(0.55), ry(7.2), 'diffusive limit: R ∝ L / ℓ', { size: 11, color: BLUE }); label(cx, gx + gw - 8, ry(1) - 7, 'ballistic limit: R does not depend on ℓ', { size: 11, color: GREEN, align: 'right' });
      label(cx, lx(1.1), ry(3.4), 'sum of the two', { size: 11, color: RED });
      const r = lmfp / L;
      cx.strokeStyle = '#6b7280'; cx.lineWidth = 1; cx.setLineDash([2, 3]); cx.beginPath(); cx.moveTo(lx(r), gy); cx.lineTo(lx(r), gy + gh); cx.stroke(); cx.setLineDash([]);
      // the slider's mean free path on the curve (red), and what the counting gives there (black)
      cx.fillStyle = RED; cx.beginPath(); cx.arc(lx(r), ry(1 + Rdiff(r)), 6, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.8; cx.stroke();
      if (Number.isFinite(this.T) && this.T > 0) { cx.fillStyle = INK; cx.beginPath(); cx.arc(lx(r), ry(1 / this.T), 4.5, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); }
      label(cx, gx + gw - 70, gy + 15, '● formula', { size: 10.5, color: RED, align: 'right' }); label(cx, gx + gw - 8, gy + 15, '● counted', { size: 10.5, color: INK, align: 'right' });
    },
  };
}

// ------------------------------------------------------------------ 3. ballistic Hall bar (a toy of TranSim)
function hallbar(el) {
  const S = stage(el, 640, 250), { cx } = S, X0 = 50, L = 400, Y0 = 44, Wc = 130, V = 200, N = 60, PX0 = 160, PX1 = 240, rnd = rng(9);
  const P = [], cnt = { D: 0, T: 0, B: 0, S: 0 };
  let sb = null;
  const spawn = (p) => { const ph = Math.asin(2 * rnd() - 1); p.x = 0.5; p.y = rnd() * Wc; p.vx = V * Math.cos(ph); p.vy = V * Math.sin(ph); p.trail = []; return p; };
  for (let i = 0; i < N; i++) { const p = spawn({}); p.x = rnd() * L; P.push(p); }
  return {
    canvas: S.canvas,
    step(dt) {
      const b = +slider(el, 'B').value; if (b !== sb) { sb = b; cnt.D = cnt.T = cnt.B = cnt.S = 0; }
      const om = b * 5.2, sub = Math.max(3, Math.ceil((V * dt) / 1.5)), h = dt / sub, c = Math.cos(om * h), s = Math.sin(om * h);
      for (const p of P) {
        for (let k = 0; k < sub; k++) {
          const vx = p.vx * c - p.vy * s, vy = p.vx * s + p.vy * c; p.vx = vx; p.vy = vy;      // the Lorentz force turns the velocity
          p.x += p.vx * h; p.y += p.vy * h;
          let end = '';
          if (p.y < 0) { if (p.x > PX0 && p.x < PX1) end = 'T'; else { p.y = -p.y; p.vy = -p.vy; } }
          else if (p.y > Wc) { if (p.x > PX0 && p.x < PX1) end = 'B'; else { p.y = 2 * Wc - p.y; p.vy = -p.vy; } }
          if (p.x <= 0) end = 'S'; else if (p.x >= L) end = 'D';
          if (end) { cnt[end]++; spawn(p); break; }
        }
        p.trail.push(p.x, p.y); if (p.trail.length > 60) p.trail.splice(0, 2);
      }
      const rc = om ? V / Math.abs(om) : Infinity;
      out(el, 'B', b === 0 ? 'no field' : `${b > 0 ? '+' : '−'}${Math.abs(b).toFixed(2)}`);
      out(el, 'rc', Number.isFinite(rc) ? `cyclotron radius ${(rc / Wc).toFixed(rc / Wc < 1 ? 2 : 1)} × the channel width${rc < Wc / 2 ? ': the carriers skip along one edge' : rc < 3 * Wc ? ': the paths bend towards one side' : ''}` : 'straight paths: both side contacts collect equally');
    },
    draw() {
      S.fit(); cx.clearRect(0, 0, 640, 250);
      cx.fillStyle = '#f8fafc'; cx.fillRect(X0, Y0, L, Wc); cx.strokeStyle = '#94a3b8'; cx.lineWidth = 1; cx.strokeRect(X0, Y0, L, Wc);
      cx.fillStyle = GOLD; cx.fillRect(X0 - 30, Y0, 30, Wc); cx.fillRect(X0 + L, Y0, 30, Wc);
      cx.fillStyle = GREEN; cx.fillRect(X0 + PX0, Y0 - 22, PX1 - PX0, 22); cx.fillStyle = ORANGE; cx.fillRect(X0 + PX0, Y0 + Wc, PX1 - PX0, 22);
      label(cx, X0 - 15, Y0 + Wc / 2 + 5, 'S', { align: 'center', bold: true, size: 15, color: INK }); label(cx, X0 + L + 15, Y0 + Wc / 2 + 5, 'D', { align: 'center', bold: true, size: 15, color: INK });
      label(cx, X0 + (PX0 + PX1) / 2, Y0 - 7, 'top', { align: 'center', bold: true, color: '#fff' }); label(cx, X0 + (PX0 + PX1) / 2, Y0 + Wc + 15, 'bottom', { align: 'center', bold: true, color: '#fff' });
      cx.save(); cx.beginPath(); cx.rect(X0, Y0, L, Wc); cx.clip(); cx.translate(X0, Y0);
      for (const p of P) {
        cx.strokeStyle = 'rgba(37,99,235,0.32)'; cx.lineWidth = 1.2; cx.beginPath(); for (let i = 0; i < p.trail.length; i += 2) i ? cx.lineTo(p.trail[i], p.trail[i + 1]) : cx.moveTo(p.trail[i], p.trail[i + 1]); cx.stroke();
        cx.fillStyle = BLUE; cx.beginPath(); cx.arc(p.x, p.y, 2.6, 0, TAU); cx.fill();
      }
      cx.restore();
      // where the carriers end up
      const bx = X0 + L + 60, tot = cnt.D + cnt.T + cnt.B + cnt.S || 1;
      label(cx, bx, 22, 'where they arrive', { bold: true, size: 12 });
      [['drain', cnt.D, GOLD], ['top', cnt.T, GREEN], ['bottom', cnt.B, ORANGE], ['back to source', cnt.S, GREY]].forEach(([n, c, col], i) => {
        const y = 40 + i * 42, f = c / tot;
        label(cx, bx, y + 2, n, { size: 11 }); cx.fillStyle = '#f1f5f9'; cx.fillRect(bx, y + 7, 84, 14); cx.fillStyle = col; cx.fillRect(bx, y + 7, 84 * f, 14);
        label(cx, bx + 88, y + 18, `${(100 * f).toFixed(0)} %`, { size: 11 });
      });
      const d = cnt.T - cnt.B, sig = Math.abs(d) > 0.06 * tot && tot > 60;
      label(cx, bx, 216, sig ? `more arrive at the ${d > 0 ? 'top' : 'bottom'}:` : 'top and bottom alike:', { size: 11 }); label(cx, bx, 231, sig ? 'a Hall voltage' : 'no Hall voltage', { size: 11, bold: true, color: sig ? RED : '#374151' });
      // the field's sense
      const b = sb || 0; label(cx, X0, 20, 'magnetic field B', { size: 11 });
      cx.strokeStyle = INK; cx.lineWidth = 1.4; cx.beginPath(); cx.arc(X0 + 104, 16, 8, 0, TAU); cx.stroke();
      if (b > 0) { cx.fillStyle = INK; cx.beginPath(); cx.arc(X0 + 104, 16, 2.5, 0, TAU); cx.fill(); } else if (b < 0) { cx.beginPath(); cx.moveTo(X0 + 99, 11); cx.lineTo(X0 + 109, 21); cx.moveTo(X0 + 109, 11); cx.lineTo(X0 + 99, 21); cx.stroke(); }
      label(cx, X0 + 118, 20, b > 0 ? 'out of the plane' : b < 0 ? 'into the plane' : 'off', { size: 11, color: '#6b7280' });
    },
  };
}

// ------------------------------------------------------------------ 4. traps and hysteresis
function traps(el, opts) {
  const S = stage(el, 640, 280), { cx } = S, tmd = !!opts.tmd, rnd = rng(3);
  const V0 = tmd ? -6 : 6, ALPHA = 0.3, POOLS = [{ share: 0.55, tau: 2.5, v: 0, name: 'adsorbates' }, { share: 0.45, tau: 14, v: 0, name: 'oxide' }];
  const sitesA = Array.from({ length: 18 }, (_, i) => ({ x: 40 + i * 14 + rnd() * 6, y: 46 + rnd() * 10, r: rnd() })), sitesO = Array.from({ length: 22 }, (_, i) => ({ x: 36 + i * 11.6 + rnd() * 5, y: 96 + rnd() * 22, r: rnd() }));
  const carriers = Array.from({ length: 34 }, () => ({ x: 34 + rnd() * 262, r: rnd() }));
  let vg = 0, sweeping = false, sdir = 1, trace = [];
  const sig = (ve) => (tmd ? Math.max(0, ve - V0) / 30 : Math.sqrt(((ve - V0) / 30) ** 2 + 0.004));
  el.querySelector('[data-act="sweep"]').onclick = (e) => { sweeping = !sweeping; e.target.textContent = sweeping ? 'Stop the sweep' : 'Sweep back and forth'; };
  el.querySelector('[data-act="empty"]').onclick = () => { for (const p of POOLS) p.v = 0; trace = []; };
  return {
    canvas: S.canvas,
    step(dt) {
      const sl = slider(el, 'vg');
      if (sweeping) { vg += sdir * 9 * dt; if (vg > 28) { vg = 28; sdir = -1; } if (vg < -28) { vg = -28; sdir = 1; } sl.value = vg; } else vg = +sl.value;
      for (const p of POOLS) p.v += ((ALPHA * p.share * vg - p.v) * dt) / p.tau;      // each kind of trap relaxes towards its share of the gate charge
      const vh = POOLS[0].v + POOLS[1].v, ve = vg - vh;
      this.vh = vh; this.ve = ve;
      const last = trace[trace.length - 1]; if (!last || Math.abs(last[0] - vg) > 0.25) { trace.push([vg, sig(ve)]); if (trace.length > 700) trace.shift(); }
      out(el, 'vg', `${vg >= 0 ? '+' : '−'}${Math.abs(vg).toFixed(1)} V`); out(el, 'vh', `${vh >= 0 ? '+' : '−'}${Math.abs(vh).toFixed(1)} V`); out(el, 've', `${ve >= 0 ? '+' : '−'}${Math.abs(ve).toFixed(1)} V`);
    },
    draw() {
      S.fit(); cx.clearRect(0, 0, 640, 280);
      const x0 = 30, x1 = 300, vh = this.vh || 0, ve = this.ve || 0;
      // cross-section: adsorbates above, channel, oxide with traps, gate
      label(cx, x0, 24, 'water and oxygen on the surface (fast)', { size: 11, color: '#6b7280' });
      cx.fillStyle = '#eef2ff'; cx.fillRect(x0, 82, x1 - x0, 110); cx.strokeStyle = '#94a3b8'; cx.lineWidth = 1; cx.strokeRect(x0, 82, x1 - x0, 110);
      label(cx, x1 - 6, 184, 'gate dielectric', { size: 11, color: '#6b7280', align: 'right' }); label(cx, x0 + 6, 138, 'traps in the oxide (slow)', { size: 11, color: '#6b7280' });
      cx.fillStyle = '#cbd5e1'; cx.fillRect(x0, 192, x1 - x0, 30); label(cx, x0 + 6, 212, 'gate', { size: 11, color: '#334155' });
      const gsign = vg > 0.5 ? '+' : vg < -0.5 ? '−' : ''; if (gsign) { const n = Math.round(Math.abs(vg) / 3); for (let i = 0; i < n; i++) label(cx, x0 + 60 + i * 20, 213, gsign, { size: 15, bold: true, color: vg > 0 ? RED : BLUE }); }
      cx.fillStyle = INK; cx.fillRect(x0, 76, x1 - x0, 5);
      const drawPool = (sites, p) => { const full = Math.min(1, Math.abs(p.v) / (ALPHA * p.share * 28)); for (const s of sites) { const on = s.r < full; cx.beginPath(); cx.arc(s.x, s.y, 4, 0, TAU); if (on) { cx.fillStyle = p.v > 0 ? BLUE : RED; cx.fill(); } else { cx.strokeStyle = '#9ca3af'; cx.lineWidth = 1; cx.stroke(); } } };
      drawPool(sitesA, POOLS[0]); drawPool(sitesO, POOLS[1]);
      // free carriers in the channel
      const nCar = tmd ? Math.max(0, ve - V0) / 30 : Math.abs(ve - V0) / 30, col = tmd || ve > V0 ? BLUE : RED;
      for (const c of carriers) if (c.r < nCar) { cx.fillStyle = col; cx.beginPath(); cx.arc(c.x, 70, 2.6, 0, TAU); cx.fill(); }
      label(cx, x0, 244, 'filled circle: a trap holding charge', { size: 10.5, color: '#6b7280' }); label(cx, x0, 258, `dots on the channel: free ${tmd ? 'electrons' : 'carriers (blue electrons, red holes)'}`, { size: 10.5, color: '#6b7280' });
      label(cx, x0, 272, vg > 0.5 ? 'gate positive: traps capture electrons, fewer are left free' : vg < -0.5 ? 'gate negative: traps give electrons up (hold positive charge)' : 'gate at zero: the traps relax', { size: 10.5, color: '#374151' });
      // conductivity against gate voltage: the path the device has taken, and the curve without traps
      const px = 350, py = 20, pw = 270, ph = 200, X = (v) => px + ((v + 30) / 60) * pw, Y = (s) => py + ph - Math.min(1.05, s) * ph * 0.92;
      cx.strokeStyle = '#d1d5db'; cx.lineWidth = 1; cx.strokeRect(px, py, pw, ph);
      label(cx, px + pw / 2, py + ph + 30, 'gate voltage (V)', { align: 'center', size: 11 }); label(cx, px + pw / 2, py + 13, 'conductivity σ', { size: 11, align: 'center' });
      for (const v of [-20, 0, 20]) { cx.strokeStyle = '#eef0f3'; cx.beginPath(); cx.moveTo(X(v), py); cx.lineTo(X(v), py + ph); cx.stroke(); label(cx, X(v), py + ph + 14, String(v), { align: 'center', size: 10 }); }
      cx.strokeStyle = GREY; cx.setLineDash([5, 4]); cx.lineWidth = 1.4; cx.beginPath(); for (let v = -30; v <= 30; v += 0.5) v === -30 ? cx.moveTo(X(v), Y(sig(v))) : cx.lineTo(X(v), Y(sig(v))); cx.stroke(); cx.setLineDash([]);
      label(cx, px + pw - 4, py + ph - 6, 'dashed: no traps', { size: 10, color: '#6b7280', align: 'right' });
      cx.strokeStyle = BLUE; cx.lineWidth = 1.8; cx.beginPath(); trace.forEach(([v, s], i) => (i ? cx.lineTo(X(v), Y(s)) : cx.moveTo(X(v), Y(s)))); cx.stroke();
      cx.fillStyle = RED; cx.beginPath(); cx.arc(X(vg), Y(sig(ve)), 5, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke();
      void vh;
    },
  };
}

const SIMS = { drude, crossover, hallbar, traps };
export function mountTheorySims(modal, isOpen, opts = {}) {
  const sims = [];
  for (const el of modal.querySelectorAll('[data-sim]')) { const f = SIMS[el.dataset.sim]; if (f) { const s = f(el, opts); s.el = el; sims.push(s); } }
  if (!sims.length) return sims;
  let last = performance.now();
  const tick = (now) => {
    if (!sims[0].el.isConnected || !isOpen()) return;            // the window was closed or its content replaced
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const vr = modal.getBoundingClientRect();
    for (const s of sims) { const r = s.canvas.getBoundingClientRect(); if (r.bottom > vr.top && r.top < vr.bottom) { s.step(dt); s.draw(); } }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return sims;
}
