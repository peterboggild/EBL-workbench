// DOM and formatting helpers.

// the root the app lives in: the document (stand-alone) or a shadow root (inside an EBL Workbench tab)
let ROOT = document;
export const setRoot = (r) => { ROOT = r; };
export const getRoot = () => ROOT;
export const $ = (id) => ROOT.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// a value with an SI prefix: si(1.2e-7, 'A') → "120 nA"
const PREFIX = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
export function si(v, unit, digits = 3) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return `0 ${unit}`;
  const a = Math.abs(v);
  for (const [f, p] of PREFIX) if (a >= f * 0.9995) return `${(v / f).toPrecision(digits).replace(/\.?0+$/, (m) => (m.includes('.') ? '' : m))} ${p}${unit}`;
  return `${v.toExponential(2)} ${unit}`;
}
export const fix = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
// 1.23·10¹² style
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const sup = (n) => String(n).split('').map((c) => SUP[c] || c).join('');
export function sci(v, digits = 3) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v))), m = v / 10 ** e;
  return `${m.toPrecision(digits)}·10${sup(e)}`;
}

export function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.style.display = 'block';
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.style.display = 'none'; }, ms);
}

// help chips: any element with data-tip shows it on hover
export function installTips() {
  const tip = $('tip');
  ROOT.addEventListener('mouseover', (e) => {
    const q = (e.composedPath ? e.composedPath()[0] : e.target).closest?.('[data-tip]');
    if (!q) { tip.style.display = 'none'; return; }
    tip.innerHTML = q.getAttribute('data-tip'); tip.style.display = 'block';
    const r = q.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.right + 8, y = r.top - 4;
    if (x + tw > innerWidth - 8) x = Math.max(8, r.left - tw - 8);
    if (y + th > innerHeight - 8) y = Math.max(8, innerHeight - th - 8);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
}

export function openModal(html, onOpen) {
  $('modal').classList.remove('wide', 'theory');
  $('modal').innerHTML = html; $('modalBack').classList.add('show');
  $('modalBack').onclick = (e) => { if (e.target === $('modalBack')) closeModal(); };
  for (const b of $('modal').querySelectorAll('[data-close]')) b.onclick = closeModal;
  if (onOpen) onOpen($('modal'));
}
export function closeModal() { $('modalBack').classList.remove('show'); }

export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// a canvas sized to its box in device pixels; returns {cx, w, h, dpr} with the transform reset
export function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const cx = canvas.getContext('2d'); cx.setTransform(1, 0, 0, 1, 0, 0);
  return { cx, w, h, dpr };
}

// "nice" axis ticks
export function ticks(a, b, n = 6) {
  if (!(b > a)) { b = a + 1; }
  const raw = (b - a) / n, e = 10 ** Math.floor(Math.log10(raw)), m = raw / e;
  const step = (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e, out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return { list: out, step };
}

// colour maps (t in 0..1) → [r, g, b]
const VIRIDIS = [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [110, 206, 88], [181, 222, 43], [253, 231, 37]];
const INFERNO = [[0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85], [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164]];
function ramp(stops, t) {
  t = Math.max(0, Math.min(1, t)); const f = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), u = f - i, a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
export const viridis = (t) => ramp(VIRIDIS, t);
export const inferno = (t) => ramp(INFERNO, t);
// diverging: −1 → red (holes), 0 → white, +1 → blue (electrons)
export function diverging(t) {
  t = Math.max(-1, Math.min(1, t));
  const c = t < 0 ? [200, 30, 40] : [30, 80, 210], a = Math.abs(t);
  return [255 + (c[0] - 255) * a, 255 + (c[1] - 255) * a, 255 + (c[2] - 255) * a];
}
