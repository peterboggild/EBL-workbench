// KOH methods prototype page: one 2D cut, three ways to etch it, drawn on top of each other.
// Wulff–Jaccodine is recomputed live (milliseconds); the level set and the arrival time on request.
import { buildCase, METHODS, measure, AIR, NIT } from './cases.js';
import { dirLabel, WAFER_FLAT_LIST } from '../../src/core/fab/crystal.js';

const PRESETS = {
  slot110: ['(100), slot along <110>: {111} walls at 54.7°, no undercut', { surface: '100', flat: '110', azimuth: 0, open: 500, gap: 0, trench: 0, depth100: 250 }],
  slot100: ['(100), slot along <100>: vertical walls, undercut = depth', { surface: '100', flat: '110', azimuth: 45, open: 500, gap: 0, trench: 0, depth100: 250 }],
  vgroove: ['(100), 300 nm slot along <110>: the V-groove stops at 212 nm', { surface: '100', flat: '110', azimuth: 0, open: 300, gap: 0, trench: 0, depth100: 800 }],
  misal: ['(100), slot 20° off <110>: misaligned mask', { surface: '100', flat: '110', azimuth: 20, open: 500, gap: 0, trench: 0, depth100: 250 }],
  w110: ['(110), trench along <112>: vertical {111} walls', { surface: '110', flat: '1-12', azimuth: 90, open: 300, gap: 0, trench: 0, depth100: 250 }],
  w111: ['(111) wafer: the surface is the slow plane', { surface: '111', flat: '1-10', azimuth: 0, open: 500, gap: 0, trench: 0, depth100: 250 }],
  stripe: ['(100) <100>: two openings, the stripe between is undercut through', { surface: '100', flat: '110', azimuth: 45, open: 300, gap: 300, trench: 0, depth100: 400 }],
  trench: ['(100) <110>: RIE trench, then KOH (convex corners)', { surface: '100', flat: '110', azimuth: 0, open: 400, gap: 0, trench: 200, depth100: 150 }],
  long: ['(100) <110>: 300 nm slot over-etched to 2 µm of (100)', { surface: '100', flat: '110', azimuth: 0, open: 300, gap: 0, trench: 0, depth100: 2000 }],
};
const COLORS = { levelset: '#2563eb', wulff: '#dc2626', arrival: '#16a34a' };

document.head.insertAdjacentHTML('beforeend', `<style>
:root { --bg:#f7f7f5; --fg:#1d1d1b; --muted:#6b6b66; --panel:#fff; --line:#deded8; }
@media (prefers-color-scheme: dark) { :root { --bg:#161615; --fg:#ececea; --muted:#9a9a94; --panel:#1f1f1d; --line:#34342f; } }
* { box-sizing: border-box; } body { margin:0; font: 14px/1.4 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
header { padding: 14px 18px 4px; } h1 { font-size: 18px; margin: 0 0 4px; } .sub { color: var(--muted); max-width: 980px; }
main { display: grid; grid-template-columns: 300px 1fr; gap: 14px; padding: 12px 18px 24px; }
@media (max-width: 860px) { main { grid-template-columns: 1fr; } }
.panel { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px; }
label { display: block; font-size: 12px; color: var(--muted); margin: 8px 0 2px; } select, input[type=number] { width: 100%; padding: 5px 6px; font: inherit; background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 6px; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } input[type=range] { width: 100%; }
.chk { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--fg); margin: 4px 0; } .sw { width: 14px; height: 4px; border-radius: 2px; display: inline-block; }
button { font: inherit; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
canvas { width: 100%; display: block; border-radius: 8px; background: #fff; }
table { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 10px; } td, th { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: right; } th:first-child, td:first-child { text-align: left; }
.stale { opacity: .45; } .note { font-size: 12px; color: var(--muted); margin-top: 8px; } .facets { font-size: 12px; margin-top: 8px; color: var(--muted); }
</style>`);
document.body.innerHTML = `
<header><h1>KOH etch — three methods on one cut</h1>
<div class="sub">Prototype for Fab Studio. <b style="color:${COLORS.wulff}">Wulff–Jaccodine</b> tracks the crystal facets exactly and updates as you drag;
the <b style="color:${COLORS.levelset}">level set</b> is what Fab Studio uses today; the <b style="color:${COLORS.arrival}">arrival time</b> was tried as a fast option and is shown for comparison.
Grey = silicon left by Wulff–Jaccodine, orange = nitride mask. 1 : 1 scale.</div></header>
<main>
  <div class="panel">
    <label>Case</label><select id="preset">${Object.entries(PRESETS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select>
    <div class="row"><div><label>Wafer surface</label><select id="surface"><option>100</option><option>110</option><option>111</option></select></div>
    <div><label>Primary flat</label><select id="flat"></select></div></div>
    <label>Cut direction: <span id="azv"></span>° from the flat</label><input id="azimuth" type="range" min="0" max="90" step="1">
    <div class="row"><div><label>Opening (nm)</label><input id="open" type="number" min="50" step="50"></div><div><label>Second opening, gap (nm)</label><input id="gap" type="number" min="0" step="50" title="0 = one opening"></div></div>
    <label>RIE trench before KOH (nm)</label><input id="trench" type="number" min="0" step="50">
    <label>Etch: <b id="dv"></b> nm of (100) &nbsp;<span id="ts" class="note"></span></label><input id="depth" type="range" min="0" max="2500" step="5">
    <div class="row"><div><label>Lateral voxel (nm)</label><input id="hx" type="number" min="2" step="1" value="10"></div><div><label>Vertical voxel (nm)</label><input id="hy" type="number" min="1" step="1" value="2"></div></div>
    <label>Show</label>
    ${Object.entries(METHODS).map(([k, m]) => `<div class="chk"><input type="checkbox" id="show_${k}" ${k !== 'arrival' ? 'checked' : ''}><span class="sw" style="background:${COLORS[k]}"></span>${m.label}</div>`).join('')}
    <div style="margin-top:8px"><button id="recompute">↻ Recompute level set / arrival</button></div>
    <div class="note">Wulff–Jaccodine updates live. The other two take longer, so they are drawn greyed when out of date until you press ↻.</div>
  </div>
  <div class="panel"><canvas id="cv" height="560"></canvas>
    <table id="tab"></table><div class="facets" id="facets"></div>
    <div class="note">Measures: depth = deepest point; wall = angle of the left wall between ¼ and ¾ of the depth; undercut = how far the etch reaches under the left mask edge. All at voxel resolution (Wulff–Jaccodine's facets themselves are exact).</div>
  </div>
</main>`;
const $ = (id) => document.getElementById(id);
const st = { res: {}, stale: {}, c: null };
function params() { return { surface: $('surface').value, flat: $('flat').value, azimuth: +$('azimuth').value, open: +$('open').value, gap: +$('gap').value, trench: +$('trench').value, depth100: +$('depth').value, hx: +$('hx').value || 10, hy: +$('hy').value || 2 }; }
function flats() { const s = $('surface').value, cur = $('flat').value; $('flat').innerHTML = WAFER_FLAT_LIST[s].map(([k, t]) => `<option value="${k}">[${k}] ${t.split(' — ')[1] || ''}</option>`).join(''); if ([...$('flat').options].some((o) => o.value === cur)) $('flat').value = cur; }
function load(k) { const p = PRESETS[k][1]; $('surface').value = p.surface; flats(); $('flat').value = p.flat; for (const f of ['azimuth', 'open', 'gap', 'trench']) $(f).value = p[f]; $('depth').value = p.depth100; full(); }
function run(k) { const t0 = performance.now(); const r = METHODS[k].run(st.c.S); return r ? { ...r, ms: performance.now() - t0, m: measure(st.c, r.mask) } : { declined: true }; }
function full() { st.c = buildCase(params()); st.res = {}; st.stale = {}; for (const k of Object.keys(METHODS)) if ($('show_' + k).checked) st.res[k] = run(k); draw(); }
function live() { st.c = buildCase(params()); st.res.wulff = $('show_wulff').checked ? run('wulff') : null; for (const k of ['levelset', 'arrival']) if (st.res[k]) st.stale[k] = true; draw(); }
function draw() {
  const c = st.c, cv = $('cv'), dpr = window.devicePixelRatio || 1, cw = cv.clientWidth, chh = 560;
  cv.width = cw * dpr; cv.height = chh * dpr; cv.style.height = chh + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, chh);
  const { W, H, hx, hy } = c, Lnm = W * hx, Hnm = H * hy, sc = Math.min((cw - 20) / Lnm, (chh - 40) / Hnm), ox = (cw - Lnm * sc) / 2, oy = 10;
  const X = (x) => ox + x * sc, Y = (y) => oy + y * sc, grid = c.s.grid[0];
  const fill = st.res.wulff && !st.res.wulff.declined ? st.res.wulff.mask : st.res.levelset?.mask;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = grid[y * W + x];
    if (m === AIR) continue;
    g.fillStyle = m === NIT ? '#f0a35e' : fill && fill[y * W + x] ? '#fde2e2' : '#a8adb5';
    g.fillRect(X(x * hx), Y(y * hy), hx * sc + 0.6, hy * sc + 0.6);
  }
  // voxel outlines of the level set / arrival results
  for (const k of ['levelset', 'arrival']) {
    const r = st.res[k]; if (!r || r.declined || !$('show_' + k).checked) continue;
    const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[y * W + x] !== AIR && !r.mask[y * W + x];
    g.strokeStyle = st.stale[k] ? '#9ca3af' : COLORS[k]; g.lineWidth = 1.6; g.setLineDash(st.stale[k] ? [4, 3] : []); g.beginPath();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x, y - 1)) { g.moveTo(X(x * hx), Y(y * hy)); g.lineTo(X((x + 1) * hx), Y(y * hy)); }
      if (!solid(x - 1, y)) { g.moveTo(X(x * hx), Y(y * hy)); g.lineTo(X(x * hx), Y((y + 1) * hy)); }
      if (!solid(x + 1, y)) { g.moveTo(X((x + 1) * hx), Y(y * hy)); g.lineTo(X((x + 1) * hx), Y((y + 1) * hy)); }
    }
    g.stroke(); g.setLineDash([]);
  }
  const wj = st.res.wulff;
  if (wj && !wj.declined && $('show_wulff').checked) {
    g.strokeStyle = COLORS.wulff; g.lineWidth = 2.4; g.lineJoin = 'round';
    for (const f of wj.fronts) { g.beginPath(); f.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(Math.min(p[1], Hnm))) : g.moveTo(X(p[0]), Y(Math.min(p[1], Hnm))))); g.stroke(); }
  }
  // scale bar
  const bar = Lnm > 3000 ? 1000 : Lnm > 1200 ? 500 : 200;
  g.fillStyle = '#111'; g.fillRect(X(0) + 8, chh - 18, bar * sc, 3); g.font = '12px system-ui'; g.fillText(`${bar} nm`, X(0) + 12 + bar * sc, chh - 13);
  // table
  const rows = Object.entries(METHODS).map(([k, m]) => {
    const r = st.res[k];
    if (!$('show_' + k).checked) return '';
    if (!r) return `<tr><td>${m.label}</td><td colspan=5>not computed — press ↻</td></tr>`;
    if (r.declined) return `<tr><td>${m.label}</td><td colspan=5>not for this geometry</td></tr>`;
    const how = k === 'wulff' ? `${r.steps} events, ${r.facets} facets` : k === 'levelset' ? `${r.steps} steps` : `${r.iterations} sweeps`;
    return `<tr class="${st.stale[k] ? 'stale' : ''}"><td><span class="sw" style="background:${COLORS[k]}"></span> ${m.label}</td><td>${r.m.maxD} nm</td><td>${isFinite(r.m.ang) ? r.m.ang.toFixed(1) + '°' : '—'}</td><td>${r.m.uc} nm</td><td>${r.ms < 10 ? r.ms.toFixed(1) : Math.round(r.ms)} ms</td><td>${how}</td></tr>`;
  }).join('');
  $('tab').innerHTML = `<tr><th>Method</th><th>Depth</th><th>Wall</th><th>Undercut</th><th>Time</th><th>Work</th></tr>${rows}`;
  // the facets of the Wulff–Jaccodine front, with their planes
  if (wj && !wj.declined && wj.fronts.length) {
    const B = c.S.basis, f = wj.fronts[0], segs = [], out = [];
    const plane = (nx, ny) => dirLabel([0, 1, 2].map((a) => nx * B.x[a] - ny * B.up[a])).replace('[', '(').replace(']', ')');
    for (let i = 0; i + 1 < f.length; i++) {
      const dx = f[i + 1][0] - f[i][0], dy = f[i + 1][1] - f[i][1], l = Math.hypot(dx, dy); if (l < 0.5) continue;
      segs.push({ nx: -dy / l, ny: dx / l, l, th: Math.atan2(dx, -dy) });
    }
    // short facets turning by small steps are a rounded corner (a smooth rate minimum): one entry
    for (let i = 0; i < segs.length;) {
      let j = i;
      while (j + 1 < segs.length && segs[j + 1].l < 12 && segs[j].l < 12 && Math.abs(segs[j + 1].th - segs[j].th) < 2 * Math.PI / 180) j++;
      if (j > i + 1) { const L = segs.slice(i, j + 1).reduce((t, s) => t + s.l, 0); out.push(`curved ${plane(segs[i].nx, segs[i].ny)} → ${plane(segs[j].nx, segs[j].ny)} ${Math.round(L)} nm (${j - i + 1} facets)`); i = j + 1; }
      else { out.push(`${plane(segs[i].nx, segs[i].ny)} ${Math.round(segs[i].l)} nm`); i++; }
    }
    $('facets').innerHTML = `<b>Facets of the first front</b> (left to right, plane and length): ${out.join(' · ')}`;
  } else $('facets').textContent = '';
  $('dv').textContent = $('depth').value; $('azv').textContent = $('azimuth').value;
  $('ts').textContent = `= ${(+$('depth').value / c.R100 / 60).toFixed(1)} min in 30 % KOH at 70 °C`;
}
$('preset').onchange = () => load($('preset').value);
$('surface').onchange = () => { flats(); live(); };
for (const id of ['flat', 'open', 'gap', 'trench', 'hx', 'hy']) $(id).onchange = live;
for (const id of ['azimuth', 'depth']) $(id).oninput = live;
for (const k of Object.keys(METHODS)) $('show_' + k).onchange = () => { if ($('show_' + k).checked && !st.res[k]) st.stale[k] = true; draw(); };
$('recompute').onclick = () => { $('recompute').textContent = 'computing…'; setTimeout(() => { for (const k of ['levelset', 'arrival']) if ($('show_' + k).checked) { st.res[k] = run(k); st.stale[k] = false; } $('recompute').textContent = '↻ Recompute level set / arrival'; draw(); }, 30); };
window.addEventListener('resize', draw);
load('slot110');
