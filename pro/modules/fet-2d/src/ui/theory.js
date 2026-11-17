// "The field effect, step by step": the background theory as one scrollable window, from the band
// structure to the conductance the instruments measure, written for the channel material of the
// device in hand (graphene, graphene between hBN, or MoS₂) and with that device's own numbers
// (gate stack, capacitance, L/W). It uses no hidden chip parameter: only what the student can know.
//
// theoryHtml({ kind: 'graphene' | 'tmd', enc, layers, eg, stack: [{name, tNm, eps}], C (F/m²), widthNm, nsq, sName, dName })
// All equations are MathML (math.js), display and inline.

import { tex, eqBox } from './math.js';

const E = 1.602176634e-19;
const R = String.raw;                 // formulas are written in math.js's notation: R`\frac{a}{b}`
const m = (f) => tex(f);              // inline
const eq = (...f) => eqBox(...f);     // display, in its box
const step = (n, title) => `<h3 class="thstep"><span class="thnum">${n}</span>${title}</h3>`;
const INK = '#111827', BLUE = '#2563eb', RED = '#dc2626', GREY = '#9ca3af', GOLD = '#d4a017';
const svg = (w, h, body, cap) => `<figure class="thfig"><svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" font-size="13">${body}</svg>${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
const txt = (x, y, s, o = '') => `<text x="${x}" y="${y}" ${o}>${s}</text>`;
const arrowDef = `<defs><marker id="tha" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${INK}"/></marker></defs>`;

// ---- figures
function figBandsGraphene() {
  const cone = (cx, ef, label, note) => {
    const top = 30, bot = 190, mid = 110, hw = 62, y = mid - ef;       // ef in px, + = up
    const half = (yy) => (Math.abs(yy - mid) / 80) * hw;
    const fill = ef >= 0
      ? `<polygon points="${cx - hw},${bot} ${cx},${mid} ${cx + hw},${bot}" fill="${BLUE}" opacity=".5"/><polygon points="${cx},${mid} ${cx - half(y)},${y} ${cx + half(y)},${y}" fill="${BLUE}" opacity=".5"/>`
      : `<polygon points="${cx - hw},${bot} ${cx - half(y)},${y} ${cx + half(y)},${y} ${cx + hw},${bot}" fill="${BLUE}" opacity=".5"/><polygon points="${cx},${mid} ${cx - half(y)},${y} ${cx + half(y)},${y}" fill="${RED}" opacity=".18"/>`;
    return `${fill}<path d="M${cx - hw} ${top}L${cx} ${mid}L${cx + hw} ${top}M${cx - hw} ${bot}L${cx} ${mid}L${cx + hw} ${bot}" stroke="${INK}" stroke-width="1.8" fill="none"/>
      <line x1="${cx - hw - 8}" x2="${cx + hw + 8}" y1="${y}" y2="${y}" stroke="${RED}" stroke-width="1.6" stroke-dasharray="5 3"/>${txt(cx + hw + 12, y + 4, 'E' + '<tspan baseline-shift="sub" font-size="10">F</tspan>', `fill="${RED}"`)}
      ${txt(cx, 212, label, 'text-anchor="middle" font-weight="600"')}${txt(cx, 229, note, `text-anchor="middle" fill="#555" font-size="12"`)}`;
  };
  return svg(620, 240, `${arrowDef}<line x1="22" x2="22" y1="195" y2="26" stroke="${INK}" marker-end="url(#tha)"/>${txt(10, 22, 'E')}
    ${cone(120, -38, 'holes (p-type)', 'gate negative')}${cone(310, 0, 'Dirac point', 'no carriers to speak of')}${cone(500, 38, 'electrons (n-type)', 'gate positive')}`,
  'The Dirac cone of graphene: the valence band (below) and the conduction band (above) touch in one point. Blue: states filled with electrons. The gate moves the Fermi level E<sub>F</sub> up or down through the point where they touch.');
}
function figBandsTmd(eg) {
  const band = (cx, ef, label, note) => {
    const mid = 70, gap = 78, hw = 58, yc = mid, yv = mid + gap, y = yc - ef;
    const par = (y0, s) => { let d = ''; for (let i = -20; i <= 20; i++) { const k = i / 20; d += `${i === -20 ? 'M' : 'L'}${(cx + k * hw).toFixed(1)} ${(y0 - s * 44 * k * k).toFixed(1)}`; } return d; };
    let el = '';
    if (ef > 0) { const kk = Math.sqrt(ef / 44); let d = `M${cx - kk * hw} ${y}`; for (let i = -20; i <= 20; i++) { const k = (i / 20) * kk; d += `L${(cx + k * hw).toFixed(1)} ${(yc - 44 * k * k).toFixed(1)}`; } el = `<path d="${d}Z" fill="${BLUE}" opacity=".5"/>`; }
    return `<path d="${par(yv, -1)}L${cx + hw} 200L${cx - hw} 200Z" fill="${BLUE}" opacity=".5"/>${el}
      <path d="${par(yc, 1)}" stroke="${INK}" stroke-width="1.8" fill="none"/><path d="${par(yv, -1)}" stroke="${INK}" stroke-width="1.8" fill="none"/>
      <line x1="${cx - hw - 8}" x2="${cx + hw + 8}" y1="${y}" y2="${y}" stroke="${RED}" stroke-width="1.6" stroke-dasharray="5 3"/>${txt(cx + hw + 12, y + 4, 'E<tspan baseline-shift="sub" font-size="10">F</tspan>', `fill="${RED}"`)}
      ${txt(cx, 222, label, 'text-anchor="middle" font-weight="600"')}${txt(cx, 239, note, 'text-anchor="middle" fill="#555" font-size="12"')}`;
  };
  return svg(620, 250, `${arrowDef}<line x1="22" x2="22" y1="200" y2="16" stroke="${INK}" marker-end="url(#tha)"/>${txt(10, 14, 'E')}
    ${band(130, -40, 'off', 'E<tspan baseline-shift="sub" font-size="10">F</tspan> in the gap: no carriers')}${band(330, 16, 'on', 'electrons in the conduction band')}
    <line x1="455" x2="455" y1="70" y2="148" stroke="${INK}" marker-start="url(#tha)" marker-end="url(#tha)"/>${txt(463, 106, `gap ≈ ${eg} eV`)}${txt(463, 124, 'no states here', 'fill="#555" font-size="12"')}
    ${txt(463, 66, 'conduction band (empty)', 'fill="#555" font-size="12"')}${txt(463, 166, 'valence band (full)', 'fill="#555" font-size="12"')}`,
  `The bands of MoS₂ near the gap. Blue: states filled with electrons. The full valence band cannot carry a current, and neither can an empty conduction band: the channel conducts only when the gate brings E<sub>F</sub> up to the conduction band.`);
}
function figCapacitor(stack, chName) {
  const L = stack.length ? stack : [{ name: 'dielectric', tNm: 0, eps: 0 }];
  const x0 = 110, x1 = 470, yCh = 78, hTot = 96, tSum = L.reduce((a, l) => a + (l.tNm || 1), 0) || 1;
  let y = yCh + 5, layers = '';
  const tones = ['#dbeafe', '#e0f2e9', '#f3e8ff', '#fde8d0'];
  L.forEach((l, i) => { const hh = Math.max(20, (hTot * (l.tNm || 1)) / tSum); layers += `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${hh}" fill="${tones[i % 4]}" stroke="#94a3b8"/>${txt((x0 + x1) / 2, y + hh / 2 + 4, `${l.name}${l.tNm ? `, d = ${l.tNm.toFixed(0)} nm, ε<tspan baseline-shift="sub" font-size="10">r</tspan> = ${l.eps}` : ''}`, 'text-anchor="middle"')}`; y += hh; });
  const yG = y, minus = [], plus = [];
  for (let i = 0; i < 9; i++) { const x = x0 + 60 + i * 30; minus.push(txt(x, yCh - 6, '−', `fill="${BLUE}" font-size="17" text-anchor="middle" font-weight="700"`)); plus.push(txt(x, yG + 17, '+', `fill="${RED}" font-size="15" text-anchor="middle" font-weight="700"`)); }
  return svg(620, yG + 78, `${arrowDef}
    <rect x="${x0}" y="${yG}" width="${x1 - x0}" height="34" fill="#cbd5e1" stroke="#64748b"/>${txt(x0 + 8, yG + 30, 'gate (doped Si)', 'font-size="12" fill="#334155"')}${plus.join('')}
    ${layers}
    <rect x="${x0}" y="${yCh}" width="${x1 - x0}" height="5" fill="${INK}"/>${minus.join('')}
    <rect x="${x0}" y="${yCh - 30}" width="46" height="30" fill="${GOLD}" stroke="#8a6d00"/>${txt(x0 + 23, yCh - 11, 'S', 'text-anchor="middle" font-weight="700"')}
    <rect x="${x1 - 46}" y="${yCh - 30}" width="46" height="30" fill="${GOLD}" stroke="#8a6d00"/>${txt(x1 - 23, yCh - 11, 'D', 'text-anchor="middle" font-weight="700"')}
    ${txt(x1 + 12, yCh + 6, `${chName}: the channel`, 'font-size="12"')}${txt(x1 + 12, yCh + 22, 'charge −Q', `font-size="12" fill="${BLUE}"`)}${txt(x1 + 12, yG + 20, 'charge +Q', `font-size="12" fill="${RED}"`)}
    <path d="M${x0 + 30} ${yG + 34}V${yG + 58}H52V${yCh - 15}H${x0}" stroke="${INK}" fill="none"/>
    <circle cx="52" cy="${(yCh + yG) / 2 + 10}" r="15" fill="#fff" stroke="${INK}"/>${txt(52, (yCh + yG) / 2 + 14, 'V<tspan baseline-shift="sub" font-size="10">g</tspan>', 'text-anchor="middle"')}
    <line x1="${x0 - 14}" x2="${x0 - 14}" y1="${yCh + 6}" y2="${yG - 1}" stroke="${INK}" marker-start="url(#tha)" marker-end="url(#tha)"/>${txt(x0 - 20, (yCh + yG) / 2 + 4, 'd', 'text-anchor="end" font-style="italic"')}`,
  `The transistor is a parallel-plate capacitor: the gate is one plate, the ${chName} the other, the dielectric lies between. A positive gate voltage puts positive charge on the gate and the same amount of negative charge (electrons) in the channel.`);
}
// σ(V_g) and, beside it, ρ = 1/σ: the same data, the way a resistance measurement shows them
function figSigma(tmd) {
  const SUBG = 'V<tspan dy="3" font-size="10">g</tspan>';
  const panel = (x0, x1, ylab, f, f2, marks) => {
    const y0 = 190, y1 = 30, X = (v) => x0 + ((v + 30) / 60) * (x1 - x0), Y = (s) => y0 - Math.min(1.06, s) * (y0 - y1);
    const path = (g, o) => { let d = ''; for (let v = -30; v <= 30; v += 0.5) d += `${v === -30 ? 'M' : 'L'}${X(v).toFixed(1)} ${Y(g(v)).toFixed(1)}`; return `<path d="${d}" fill="none" ${o}/>`; };
    return `<line x1="${x0}" x2="${x1 + 12}" y1="${y0}" y2="${y0}" stroke="${INK}" marker-end="url(#tha)"/><line x1="${x0}" x2="${x0}" y1="${y0}" y2="${y1 - 12}" stroke="${INK}" marker-end="url(#tha)"/>
      ${txt(x1 + 16, y0 + 4, SUBG)}${txt(x0 - 8, y1 - 14, ylab, 'text-anchor="end"')}<line x1="${X(0)}" x2="${X(0)}" y1="${y0}" y2="${y0 + 5}" stroke="${INK}"/>${txt(X(0), y0 + 18, '0', 'text-anchor="middle" font-size="12"')}
      ${path(f, `stroke="${BLUE}" stroke-width="2.2"`)}${path(f2, `stroke="${BLUE}" stroke-width="1.5" stroke-dasharray="6 4"`)}${marks(X, Y, y0)}`;
  };
  const v0 = tmd ? -6 : 6, name = tmd ? 'th' : 'D';
  const mark0 = (X, Y, y0) => `<line x1="${X(v0)}" x2="${X(v0)}" y1="${y0}" y2="${y0 + 5}" stroke="${RED}" stroke-width="2"/>${txt(X(v0), y0 + 18, `V<tspan dy="3" font-size="10">${name}</tspan>`, `text-anchor="middle" fill="${RED}"`)}`;
  let a, b;
  if (tmd) {
    const s = (d) => (v) => Math.max(0, (v - v0 - d) / 42), r = (d) => (v) => (v - v0 - d > 0.4 ? Math.min(1.06, 4.4 / (v - v0 - d)) : 1.06);
    a = panel(48, 270, 'σ', s(0), s(7), (X, Y, y0) => `${mark0(X, Y, y0)}${txt(X(-21), Y(0.07), 'off', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(8), Y(0.6), 'slope = C<tspan dy="3" font-size="10">g</tspan><tspan dy="-3"> μ</tspan>', `fill="${BLUE}" text-anchor="end" font-size="12"`)}`);
    b = panel(360, 582, 'ρ = 1/σ', r(0), r(7), (X, Y, y0) => `${mark0(X, Y, y0)}${txt(X(-19), Y(0.9), 'off: ρ → ∞', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(20), Y(0.3), 'on', 'text-anchor="middle" fill="#555" font-size="12"')}`);
  } else {
    const s = (d) => (v) => Math.sqrt(((v - v0 - d) / 30) ** 2 * 0.72 + 0.012), r = (d) => (v) => 0.104 / s(d)(v);
    a = panel(48, 270, 'σ', s(0), s(5), (X, Y, y0) => `${mark0(X, Y, y0)}${txt(X(-23), Y(0.5), 'holes', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(19), Y(0.62), 'electrons', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(13), Y(0.04), 'σ<tspan dy="3" font-size="10">min</tspan>', 'font-size="12"')}`);
    b = panel(360, 582, 'ρ = 1/σ', r(0), r(5), (X, Y, y0) => `${mark0(X, Y, y0)}${txt(X(-18), Y(0.3), 'holes', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(22), Y(0.52), 'electrons', 'text-anchor="middle" fill="#555" font-size="12"')}${txt(X(-3), Y(0.98), 'peak: 1/σ<tspan dy="3" font-size="10">min</tspan>', 'font-size="12" text-anchor="end"')}`);
  }
  return svg(620, 222, `${arrowDef}${a}${b}`, tmd
    ? 'The simple picture for MoS₂. Left, the conductivity: nothing below the threshold voltage, a straight line above it, whose slope gives the mobility. Right, the same as a resistivity, which is what a resistance measurement shows: very large when off, falling as 1/(V<sub>g</sub> − V<sub>th</sub>) when on. Dashed: sweeping back, shifted by the trapped charge (step 6).'
    : 'The simple picture for graphene. Left, the conductivity: a V around the Dirac point, with holes on the left and electrons on the right; the slopes give the mobility. Right, the same as a resistivity, which is what a resistance measurement shows: a peak at the Dirac point, the usual way to find it. Dashed: sweeping back, shifted by the trapped charge (step 6).');
}
// the channel seen from above: length L between the contacts, width W, and the squares the current crosses
function figDevice(chName) {
  const cx0 = 170, cx1 = 470, cy0 = 62, cy1 = 122, n = 5, sq = (cx1 - cx0) / n;
  let sqs = ''; for (let i = 1; i < n; i++) sqs += `<line x1="${cx0 + i * sq}" x2="${cx0 + i * sq}" y1="${cy0}" y2="${cy1}" stroke="#64748b" stroke-dasharray="4 3"/>`;
  let nums = ''; for (let i = 0; i < n; i++) nums += txt(cx0 + (i + 0.5) * sq, (cy0 + cy1) / 2 + 5, String(i + 1), 'text-anchor="middle" fill="#fff" font-size="13"');
  return svg(620, 190, `${arrowDef}
    <rect x="${cx0}" y="${cy0}" width="${cx1 - cx0}" height="${cy1 - cy0}" fill="#4b5563" stroke="${INK}"/>${sqs}${nums}
    <rect x="80" y="32" width="${cx0 - 80}" height="120" fill="${GOLD}" stroke="#8a6d00"/>${txt(125, 98, 'S', 'text-anchor="middle" font-weight="700" font-size="17"')}
    <rect x="${cx1}" y="32" width="90" height="120" fill="${GOLD}" stroke="#8a6d00"/>${txt(cx1 + 45, 98, 'D', 'text-anchor="middle" font-weight="700" font-size="17"')}
    <line x1="${cx0 + 2}" x2="${cx1 - 2}" y1="150" y2="150" stroke="${INK}" marker-start="url(#tha)" marker-end="url(#tha)"/>${txt((cx0 + cx1) / 2, 170, 'L', 'text-anchor="middle" font-style="italic" font-size="15"')}
    <line x1="${cx1 + 100}" x2="${cx1 + 100}" y1="${cy0 + 2}" y2="${cy1 - 2}" stroke="${INK}" marker-start="url(#tha)" marker-end="url(#tha)"/><line x1="${cx1 + 92}" x2="${cx1 + 108}" y1="${cy0}" y2="${cy0}" stroke="${INK}"/><line x1="${cx1 + 92}" x2="${cx1 + 108}" y1="${cy1}" y2="${cy1}" stroke="${INK}"/>${txt(cx1 + 110, (cy0 + cy1) / 2 + 5, 'W', 'font-style="italic" font-size="15"')}
    <path d="M30 92H76" stroke="${INK}" marker-end="url(#tha)"/>${txt(28, 84, 'I', 'font-style="italic" font-size="14"')}
    ${txt((cx0 + cx1) / 2, 50, `${chName} channel, seen from above`, 'text-anchor="middle" font-size="12" fill="#555"')}`,
  'The channel from above. Its length L is the distance between the contacts, its width W the size across the current. Here L/W = 5: the current crosses five squares in a row, so the resistance is five times the sheet resistance.');
}
function figChain(chName) {
  const y = 58, sb = (s) => `<tspan dy="3" font-size="10">${s}</tspan><tspan dy="-3"> </tspan>`;
  const box = (x, yy, w, h, label, col) => `<rect x="${x}" y="${yy}" width="${w}" height="${h}" fill="${col}" stroke="${INK}" rx="3"/>${txt(x + w / 2, yy + h / 2 + 5, label, 'text-anchor="middle"')}`;
  const tap = (x, name, col) => `<path d="M${x} ${y + 14}V${y + 32}M${x} ${y + 56}V${y + 74}" stroke="#374151" stroke-width="1.4"/>${box(x - 24, y + 32, 48, 24, `R${sb('c')}`, '#fff')}
    <circle cx="${x}" cy="${y + 86}" r="12" fill="${col}"/>${txt(x, y + 90, name, 'text-anchor="middle" fill="#fff" font-size="11" font-weight="700"')}`;
  return svg(620, 215, `<line x1="40" x2="580" y1="${y}" y2="${y}" stroke="${INK}"/>
    <circle cx="40" cy="${y}" r="13" fill="${RED}"/>${txt(40, y + 5, 'S', 'text-anchor="middle" fill="#fff" font-weight="700"')}<circle cx="580" cy="${y}" r="13" fill="${BLUE}"/>${txt(580, y + 5, 'D', 'text-anchor="middle" fill="#fff" font-weight="700"')}
    ${box(84, y - 12, 48, 24, `R${sb('c')}`, '#fde8d0')}${box(190, y - 14, 240, 28, `R${sb('channel')}= (L/W) / σ`, '#dbeafe')}${box(488, y - 12, 48, 24, `R${sb('c')}`, '#fde8d0')}
    ${tap(250, 'V1', '#16a34a')}${tap(370, 'V2', '#ea580c')}
    <path d="M262 ${y + 86}H358" stroke="#374151" stroke-dasharray="3 3"/>${txt(310, y + 81, 'voltmeter', 'text-anchor="middle" font-size="12" fill="#374151"')}
    ${txt(108, y - 22, 'contact', 'text-anchor="middle" font-size="12" fill="#555"')}${txt(310, y - 24, `the ${chName} between the contacts`, 'text-anchor="middle" font-size="12" fill="#555"')}${txt(512, y - 22, 'contact', 'text-anchor="middle" font-size="12" fill="#555"')}
    ${txt(408, y + 49, 'contacts of the voltmeter probes', 'font-size="12" fill="#555"')}
    ${txt(310, y + 124, 'The current flowing through the voltmeter is extremely small;', 'text-anchor="middle" font-size="12.5" fill="#374151"')}
    ${txt(310, y + 141, 'therefore there is a negligible voltage drop across its two contact resistances.', 'text-anchor="middle" font-size="12.5" fill="#374151"')}`,
  'What the current meets between source and drain: a contact, the channel, another contact (coloured: they carry the full current). The voltmeter probes V1 and V2 have contact resistances too (white), but almost no current flows through them, so the voltmeter reads the voltage along the channel alone.');
}

// a simulation's place in the text (theorysims.js fills it): title, sliders, a line on what it shows
const simBox = (name, title, controls, note) => `<div class="thsim" data-sim="${name}"><div class="thsim-h"><span>▶</span> Try it: ${title}</div><div class="thsim-view"></div><div class="thsim-ctl">${controls}</div><p class="thsim-note">${note}</p></div>`;
const range = (name, label, min, max, st, val) => `<label class="thsim-in"><span class="thsim-l">${label}</span><input type="range" data-in="${name}" min="${min}" max="${max}" step="${st}" value="${val}"><span class="thsim-o" data-out="${name}"></span></label>`;
const readout = (name, label) => `<span class="thsim-r">${label ? label + ' ' : ''}<b data-out="${name}"></b></span>`;

export function theoryHtml(d) {
  const tmd = d.kind === 'tmd', ch = tmd ? 'MoS₂' : 'graphene', C = d.C || 0;
  const stack = (d.stack || []).filter((l) => l.tNm > 0);
  const nPerV = C / E / 1e4;                          // cm⁻² per volt
  const muEx = tmd ? 20 : d.enc ? 30000 : 5000, dV = 10, nEx = nPerV * dV, sigEx = C * dV * muEx * 1e-4, rsq = 1 / sigEx;
  const fmtR = (r) => (r >= 1e6 ? `${(r / 1e6).toFixed(1)} MΩ` : r >= 1e3 ? `${(r / 1e3).toFixed(1)} kΩ` : `${r.toFixed(0)} Ω`);
  const e12 = (n) => `${(n / 1e12).toFixed(2)}·10¹² cm⁻²`;
  // symbols used in the running text
  const Cg = m(R`C_\text{g}`), Vg = m(R`V_\text{g}`), EF = m('E_F'), V0 = m(tmd ? R`V_\text{th}` : R`V_\text{D}`), Vh = m(R`V_\text{hys}`), Rc = m(R`R_\text{c}`), kF = m('k_F'), lm = m('ℓ'), mu = m('μ'), sg = m('σ'), nn = m('n');
  const V0t = tmd ? R`V_\text{th}` : R`V_\text{D}`;
  const capNum = C ? `<p class="thnum-box"><b>This device.</b> ${stack.length > 1 ? `The dielectrics lie in series, and capacitors in series add as ${m(R`1/C = 1/C_1 + 1/C_2`)}: ` : ''}${stack.map((l) => `${l.name} ${l.tNm.toFixed(0)} nm (${m('ε_r')} = ${l.eps})`).join(' and ')} give ${Cg} = <b>${(C * 1e5).toFixed(1)} nF/cm²</b>.</p>` : '';
  const out = [];
  out.push(`<h2>The field effect, step by step</h2>
    <p class="thlead">How a voltage on the gate changes the current through ${tmd ? 'a MoS₂' : d.enc ? 'an hBN/graphene/hBN' : 'a graphene'} transistor: from the band structure to the conductance that the instruments measure, and on to what the carriers do between collisions. The numbers are those of the device you have loaded.</p>`);

  // 1 bands
  out.push(step(1, `The bands of ${ch}`));
  if (tmd) out.push(`<p>Electrons in a crystal can only have energies inside <b>bands</b>. MoS₂ is a <b>semiconductor</b>: its highest full band (the valence band) and its lowest empty band (the conduction band) are separated by a <b>gap</b> of about ${d.eg ?? 1.8} eV${d.layers > 1 ? ` (for ${d.layers} layers; a single layer has 1.8 eV)` : ''}, where there are no states at all.</p>
    ${figBandsTmd(d.eg ?? 1.8)}
    <p>Near the bottom of the conduction band, at the energy ${m('E_c')}, the energy rises as the square of the wave number ${m('k')}, as for a free particle with an effective mass ${m(R`m^* ≈ 0.5\,m_0`)}:</p>
    ${eq(R`E = E_c + \frac{ħ^2 k^2}{2 m^*}`)}
    <p>States are filled from the bottom up to the <b>Fermi level</b> ${EF}. Only electrons in a partly filled band can carry a current. As made, MoS₂ has some extra electrons from sulphur vacancies (it is <b>n-type</b>), so ${EF} lies close to the conduction band.</p>`);
  else out.push(`<p>Electrons in a crystal can only have energies inside <b>bands</b>. In graphene the valence band and the conduction band touch in a single point, the <b>Dirac point</b>. There is no gap, and near that point the energy rises linearly with the wave number ${m('k')}, as for a particle without mass moving at the Fermi velocity ${m(R`v_F ≈ 10^6`)} m/s:</p>
    ${eq(R`E = ± ħ v_F |k|`)}
    ${figBandsGraphene()}
    <p>States are filled from the bottom up to the <b>Fermi level</b> ${EF}. With ${EF} above the Dirac point the carriers are electrons; below it, the missing electrons in the valence band act as positive carriers, <b>holes</b>. A carrier density ${nn} puts the Fermi level at</p>
    ${eq(R`E_F = ħ v_F \sqrt{π n}`)}
    <p>which is about 0.12 eV at ${nn} = 10¹² cm⁻². Graphene can therefore conduct with either kind of carrier, and never switches off completely.${d.enc ? ` Between two hBN crystals it is flat, clean and sealed from the air, so almost nothing but the gate decides where ${EF} lies.` : ''}</p>`);

  // 2 capacitor
  out.push(step(2, 'The gate is a capacitor'));
  out.push(`${figCapacitor(stack, ch)}
    <p>A capacitor holds a charge ${m('Q')} proportional to the voltage ${m('V')} across it:</p>
    ${eq('Q = C V')}
    <p>For two parallel plates of area ${m('A')}, a distance ${m('d')} apart, with a dielectric of relative permittivity ${m('ε_r')} between them:</p>
    ${eq(R`C = \frac{ε_0 ε_r A}{d} \quad → \quad C_\text{g} ≡ \frac{C}{A} = \frac{ε_0 ε_r}{d}`)}
    <p>The capacitance per area, ${Cg}, is all that matters from here on: a thinner dielectric, or one with a higher ${m('ε_r')}, gives more charge per volt.</p>${capNum}`);

  // 3 carriers
  out.push(step(3, 'The charge is carriers'));
  out.push(`<p>The charge on the channel consists of ${m('N')} carriers, each with the elementary charge ${m('e')}:</p>
    ${eq('Q = N e')}
    <p>Put the two expressions for ${m('Q')} together and divide by the area. With ${m('n = N/A')}, the carrier density per area:</p>
    ${eq(R`C V_\text{g} = N e \quad → \quad n = \frac{C_\text{g} V_\text{g}}{e}`)}
    <p>The gate voltage sets the number of carriers, in direct proportion. This is the <b>field effect</b>.</p>
    ${C ? `<p class="thnum-box"><b>This device.</b> Each volt on the gate adds ${e12(nPerV)}; ${dV} V adds ${e12(nEx)}. For comparison, ${tmd ? 'a layer of MoS₂ has 1.2·10¹⁵ molybdenum atoms per cm²' : 'graphene has 3.8·10¹⁵ atoms per cm²'}: the gate moves about one electron per ${Math.round((tmd ? 1.16e15 : 3.8e15) / nEx).toLocaleString('en-US')} atoms.</p>` : ''}`);

  // 4 conductivity
  out.push(step(4, 'Carriers conduct: the mobility'));
  out.push(`<p>In an electric field the carriers drift with a speed proportional to the field. The constant of proportionality is the <b>mobility</b> ${mu} (in cm²/Vs): how easily the carriers move between collisions with impurities, defects and lattice vibrations. The conductivity of a sheet is the number of carriers, times their charge, times their mobility:</p>
    ${eq('σ = n e μ')}
    <p>For a sheet ${sg} is a conductance (in siemens); its inverse is the <b>sheet resistance</b> ${m(R`R_□ = 1/σ`)}, in ohms per square.</p>`);

  // 5 the FET equation
  out.push(step(5, 'Together: the transistor equation'));
  out.push(`<p>Insert ${nn} from step 3 into ${sg} from step 4. The elementary charge cancels:</p>
    ${eq(R`σ = \frac{C_\text{g} V_\text{g}}{e}\, e\, μ = C_\text{g}\, μ\, V_\text{g}`)}
    <p>This would hold if the channel had no carriers at ${Vg} = 0. It usually has: ${tmd ? `MoS₂ is n-type as made, with a donor density ${m(R`n_\text{D}`)}, so the gate must first remove those electrons. The conductivity reaches zero at the <b>threshold voltage</b>` : `adsorbed molecules and charges in the substrate dope the graphene, usually with holes (a density ${m(R`n_\text{imp}`)}), so the gate must first compensate them. The carrier density passes through zero at the <b>Dirac voltage</b>`}</p>
    ${eq(tmd ? R`V_\text{th} = −\frac{e\, n_\text{D}}{C_\text{g}}` : R`V_\text{D} = \frac{e\, n_\text{imp}}{C_\text{g}}`)}
    <p>and the gate voltage counts from there:</p>
    ${tmd ? eq(R`σ = C_\text{g}\, μ\, (V_\text{g} − V_\text{th}) \quad \text{for } V_\text{g} > V_\text{th}, \quad σ = 0 \text{ below}`) : eq(R`σ = C_\text{g}\, μ\, |V_\text{g} − V_\text{D}|`)}
    ${figSigma(tmd)}
    <p>${tmd ? 'Below the threshold the Fermi level is in the gap and the channel is off. Above it the conductivity rises in a straight line.' : 'To the right of the Dirac point the carriers are electrons, to the left holes; both conduct, which gives the V shape.'} Read backwards, the equation gives the two numbers every transistor measurement is after: ${V0} tells the doping, and the slope tells the mobility,</p>
    ${eq(R`μ = \frac{1}{C_\text{g}} \frac{\text{d}σ}{\text{d}V_\text{g}}`)}
    ${C ? `<p class="thnum-box"><b>This device.</b> With a mobility of ${muEx.toLocaleString('en-US')} cm²/Vs (a typical value for ${tmd ? 'MoS₂ on oxide' : d.enc ? 'graphene between hBN in a narrow channel' : 'graphene on oxide'}; your chip has its own), ${dV} V beyond ${V0} gives ${sg} = ${(sigEx * 1e6).toFixed(sigEx * 1e6 < 10 ? 2 : 0)} µS, a sheet resistance of ${fmtR(rsq)} per square.</p>` : ''}`);

  // 6 hysteresis
  out.push(step(6, 'Charge that gets stuck: hysteresis'));
  out.push(`<p>Not all the charge the gate induces ends up as free carriers. Some is captured by <b>traps</b> near the channel: water and oxygen on the surface, defects in the dielectric. Trapped charge (a density ${m(R`n_\text{t}`)}) is counted by the capacitor but does not conduct, so it shifts the curve by</p>
    ${eq(R`V_\text{hys} = \frac{e\, n_\text{t}}{C_\text{g}}`)}
    ${eq(tmd ? R`σ = \frac{C_\text{g} (V_\text{g} − V_\text{th} − V_\text{hys})}{e}\, e\, μ` : R`σ = \frac{C_\text{g} |V_\text{g} − V_\text{D} − V_\text{hys}|}{e}\, e\, μ`)}
    <p>The traps fill and empty slowly, over seconds to minutes, so ${Vh} depends on where the gate has been. Sweeping up and sweeping back give two curves, displaced along the voltage axis: the <b>hysteresis</b>. It is small when the ${ch} is protected${tmd ? ' (between hBN)' : d.enc ? ', as it is here between hBN' : ' (between hBN)'}, and large on bare oxide in air. Sweep slowly, or wait at the start, and it changes.</p>
    ${simBox('traps', 'traps that fill and empty', `${range('vg', 'Gate voltage', -28, 28, 0.5, 0)}<button class="btn small" type="button" data-act="sweep">Sweep back and forth</button><button class="btn small" type="button" data-act="empty">Empty the traps</button>${readout('vh', 'V<sub>hys</sub> from the traps')}${readout('ve', 'effective gate voltage')}`,
      `Move the gate voltage and watch. The two kinds of trap follow it at their own pace: the adsorbates on the surface within seconds, the traps in the oxide much more slowly. What they hold is subtracted from the gate voltage, so the red point runs along a curve that depends on where the gate has been. Sweep back and forth and the loop opens; stop anywhere and the point creeps on while the traps catch up. (Times shortened; a share of 30 % of the gate charge trapped.)`)}`);

  // 7 geometry
  out.push(step(7, 'From conductivity to conductance: the shape'));
  out.push(`<p>The conductivity ${sg} belongs to the material; the instruments measure the <b>conductance</b> ${m('G = I/V')} of a piece of it. For a rectangular channel of width ${m('W')} and length ${m('L')} (between the contacts):</p>
    ${figDevice(ch)}
    ${eq(R`G = σ \frac{W}{L} \quad \quad R = \frac{1}{G} = R_□ \frac{L}{W}`)}
    <p>${m('L/W')} is the <b>number of squares</b> the current crosses: a channel twice as long has twice the resistance, one twice as wide has half. For a shape that is not a rectangle (voltage arms, rounded contacts) the same holds with an effective number of squares, which the finite-element model computes; "The device" card shows it once S and D are placed.</p>
    ${Number.isFinite(d.nsq) ? `<p class="thnum-box"><b>This device.</b> Between ${d.sName} and ${d.dName} there are ${m('L/W')} = ${d.nsq.toFixed(2)} squares. With the sheet resistance of step 5 the channel would have ${m('R')} = ${fmtR(rsq * d.nsq)}. Turned round, a measured conductance gives the conductivity: ${m(R`σ = G\, L/W`)} (the quantity "Sheet conductance" in the transfer-curve menu).</p>` : '<p class="thnum-box"><b>This device.</b> Place S and D (step 2 on the left) to see its number of squares here.</p>'}`);

  // 8 contacts
  out.push(step(8, 'The contacts are in the way'));
  out.push(`${figChain(ch)}
    <p>The current has to get from the metal into the ${ch} and out again. Each contact adds a resistance ${Rc}, in series with the channel. What a source and a current meter on S and D see (a <b>two-probe</b> measurement) is</p>
    ${eq(R`R_\text{2p} = \frac{V_\text{SD}}{I} = \frac{1}{σ} \frac{L}{W} + 2 R_\text{c}`)}
    <p>so the conductance comes out too low and the mobility read from its slope too small. Two more needles on separate electrodes fix it: a voltmeter draws almost no current, so although its probes have contact resistances of their own, hardly any voltage drops across them, and it reads the voltage ${m('V_{12}')} along the channel alone (<b>four-probe</b>):</p>
    ${eq(R`R_\text{4p} = \frac{V_{12}}{I} = \frac{1}{σ} \frac{L_{12}}{W}`)}
    <p>${tmd ? `For MoS₂ this matters a great deal. A metal on a semiconductor forms a <b>Schottky barrier</b>, and its resistance is often larger than that of the channel. It also depends on the gate: the barrier thins as the MoS₂ under the metal fills with electrons, so ${Rc} falls as the transistor turns on.` : d.enc ? 'Here the top of the graphene is covered by hBN, so the metal can only touch its etched edge: a one-dimensional <b>edge contact</b>, whose resistance is inversely proportional to its length. In a narrow device like this one the two contacts easily outweigh the channel.' : 'For graphene the contact resistance is a few hundred ohms per contact when the interface is clean, more with resist residue under the metal. Near the Dirac point the channel dominates; far from it, where the channel conducts well, the contacts take over and the two-probe curve flattens.'} A contact can also simply be bad, or missing: comparing different pairs of electrodes tells.</p>`);

  // 9 Drude, Boltzmann, mean free path
  const nRef = tmd ? 5e16 : 1e16, kFref = Math.sqrt(Math.PI * nRef), HB_E = 6.582119569e-16;
  const lOf = (muCm) => HB_E * muCm * 1e-4 * kFref;              // m
  const lEx = lOf(muEx), kl = kFref * lEx;
  const fmtL = (l) => (l >= 1e-6 ? `${(l * 1e6).toFixed(1)} µm` : l >= 1e-8 ? `${(l * 1e9).toFixed(0)} nm` : `${(l * 1e9).toFixed(1)} nm`);
  out.push(step(9, 'What the mobility means: collisions and the mean free path'));
  out.push(`<p>So far the mobility was just a number. Behind it is a picture due to <b>Drude</b>: a carrier is accelerated by the field ${m(R`\text{E}`)} for a time ${m('τ')}, on average, until a collision sends it off in a random direction and it starts again. Between collisions it gains the drift velocity ${m(R`v_\text{d} = e\,\text{E}\,τ / m`)}, so</p>
    ${eq(R`μ = \frac{e\, τ}{m} \quad \quad σ = n e μ = \frac{n e^2 τ}{m}`)}
    ${simBox('drude', 'Drude\'s picture', `${range('field', 'Field', -1, 1, 0.05, 0.5)}${range('tau', 'Time between collisions τ', 0.3, 3, 0.1, 1)}`,
      `Each electron flies in a straight line (bent a little by the field) until a collision, marked by a red ring, sends it off in a new random direction. With no field they go nowhere on average. Switch the field on and the whole cloud drifts: slowly compared with the speed of the electrons themselves, and in proportion to both the field and the time between collisions. The blue arrow is the measured drift, the red one Drude's a·τ.`)}
    <p>Drude imagined all the electrons drifting. Quantum mechanics changes who takes part: the states below the Fermi level are full and cannot respond, so only the carriers <b>at the Fermi level</b> carry the current. They all move with the Fermi velocity ${m('v_F')}, in all directions, and the field merely tilts their distribution a little. This is the <b>Boltzmann</b> transport picture, and for a sheet it gives</p>
    ${eq(R`σ = \frac{e^2}{2}\, D(E_F)\, v_F^2\, τ`)}
    <p>where ${m('D(E_F)')} is the density of states at the Fermi level. The distance a carrier travels between collisions is the <b>mean free path</b> ${lm} (a script ℓ, to keep it apart from the length ${m('L')} of the channel and from the digit 1)</p>
    ${eq(R`ℓ = v_F\, τ`)}
    <p>Two more facts turn this into a formula worth remembering. In two dimensions the filled states occupy a disc of radius ${kF} (the Fermi wave number) in ${m('k')}-space, and with two spin directions and two valleys each ${m('k')} holds four electrons, so</p>
    ${eq(R`n = \frac{k_F^2}{π} \quad → \quad k_F = \sqrt{π n}`)}
    <p>${tmd ? `(this is for a monolayer; in thicker MoS₂ six valleys share the electrons and ${kF} is smaller). For the parabolic band of MoS₂, ${m(R`v_F = ħ k_F / m^*`)}; put that and ${m(R`n = k_F^2/π`)} into Drude's formula` : `For graphene, ${m(R`D(E_F) = 2 k_F / (π ħ v_F)`)}; put that into Boltzmann's formula`} and everything specific to the material drops out:</p>
    ${eq(R`σ = \frac{2 e^2}{h}\, k_F\, ℓ`)}
    <p>The same result holds for ${tmd ? 'graphene, with its quite different bands' : 'an ordinary parabolic band, such as that of MoS₂'}. It says that the conductivity, measured in units of the conductance quantum ${m(R`2e^2/h`)} (1/12.9 kΩ), is the mean free path counted in electron wavelengths: ${m(R`k_F ℓ = 2π\, ℓ / λ_F`)}. Comparing with ${m('σ = n e μ')} gives the mean free path from the mobility:</p>
    ${eq(R`ℓ = \frac{ħ}{e}\, μ\, \sqrt{π n}`)}
    <p class="thnum-box"><b>Numbers.</b> At ${nn} = ${tmd ? '5' : '1'}·10¹² cm⁻² (${kF} = ${(kFref / 1e8).toFixed(2)} nm⁻¹, a wavelength of ${(2 * Math.PI / kFref * 1e9).toFixed(0)} nm) a mobility of ${muEx.toLocaleString('en-US')} cm²/Vs means ${lm} = ${fmtL(lEx)} and ${m('k_F ℓ')} = ${kl >= 10 ? kl.toFixed(0) : kl.toFixed(1)}. ${tmd ? `For comparison, graphene on oxide (5,000 cm²/Vs at 10¹² cm⁻²) has ${lm} ≈ 60 nm, and graphene between hBN (100,000 cm²/Vs) more than a micrometre.` : `For comparison: ${d.enc ? 'graphene on oxide (5,000 cm²/Vs) has ' + fmtL(lOf(5000)) : 'graphene between hBN (100,000 cm²/Vs) has ' + fmtL(lOf(100000))}, and MoS₂ on oxide (20 cm²/Vs at 5·10¹² cm⁻²) only about 0.5 nm.`}</p>
    <p>${tmd ? `<b>A warning for MoS₂.</b> The picture of free flights between collisions needs ${m(R`k_F ℓ ≫ 1`)}: the carrier must travel many wavelengths before it scatters. Here ${m('k_F ℓ')} is below 1, which is the same as saying ${sg} is below about ${m(R`2e^2/h`)}. MoS₂ on oxide at room temperature sits at this limit (it is where MoS₂ is seen to cross over from metallic to insulating behaviour on cooling). The formula ${m('σ = n e μ')} still describes the measurements, with ${mu} an effective mobility, but one should not picture the electrons as flying freely.` : `The picture of free flights between collisions needs ${m(R`k_F ℓ ≫ 1`)}: the carrier must travel many wavelengths before it scatters. In graphene this holds everywhere except close to the Dirac point, where ${m('σ ≈ 4e^2/h')} means ${m('k_F ℓ ≈ 2')}: there the carriers are few, the puddles decide, and the simple picture is at its limit.`}</p>`);

  // 10 ballistic
  const W = (d.widthNm || 0) * 1e-9;
  out.push(step(10, 'When the mean free path reaches the device: from diffusive to ballistic'));
  out.push(`<p>Everything above assumed that a carrier collides many times on its way from source to drain: <b>diffusive</b> transport. Then the resistance grows in proportion to the length, ${m(R`R = L / (W σ)`)}, and "conductivity" is a property of the material.</p>
    <p>If the mean free path becomes longer than the device, a carrier crosses without any collision: <b>ballistic</b> transport. One might expect no resistance at all, but a channel of width ${m('W')} only has room for a limited number of electron waves side by side, ${m(R`M = k_F W / π`)} "modes" for each spin and valley, and each mode carries a conductance of at most ${m(R`e^2/h`)} (Landauer). With four spin and valley states:</p>
    ${eq(R`G_\text{ballistic} = \frac{4 e^2}{h}\, \frac{k_F W}{π}`)}
    <p>This conductance does not depend on the length at all, and it is no longer a property of the material but of the opening the carriers must pass. In between the two regimes the resistances simply add, to a good approximation:</p>
    ${eq(R`R = \frac{h}{2 e^2 k_F W} \left( \frac{π}{2} + \frac{L}{ℓ} \right)`)}
    <p>The second term is the diffusive resistance (step 7 with ${m(R`σ = (2e^2/h)\, k_F ℓ`)}), the first the ballistic one. They are equal when ${m(R`L ≈ 1.6\, ℓ`)}: that is where the transition lies. A long channel (${m(R`L ≫ ℓ`)}) is diffusive; a short one (${m(R`L ≪ ℓ`)}) has a resistance set by its width alone.</p>
    ${simBox('crossover', 'from diffusive to ballistic', `${range('mfp', 'Mean free path ℓ', -1.3, 1.3, 0.05, -0.6)}${readout('regime', '')}${readout('T', '')}`,
      `A two-terminal channel with fixed scatterers (grey). Carriers enter from the source in all forward directions; each is followed until it reaches the drain or returns to the source. The slider sets how many scatterers there are, and so the mean free path, from a tenth of the channel length to ten times it. The plot below shows the resistance in units of the ballistic one, against the mean free path ℓ. The red curve is the formula above, the sum of its two limits: the diffusive one (blue, dashed), which falls as 1/ℓ, and the ballistic one (green, dashed), which does not depend on ℓ at all. The red dot marks the slider's mean free path on the curve and moves as you drag it; the black point is what the counting gives there, and settles onto the red one as carriers arrive. To the left the resistance follows the blue line and grows with every added scatterer; to the right the curve flattens onto the green line: removing the last scatterers no longer helps.`)}
    <p>The edges matter too. In a channel narrower than the mean free path the carriers hit the rough edges before anything else, and the mean free path is then roughly the width: the mobility one extracts depends on the size of the device, not only on the material.</p>
    <p class="thnum-box"><b>This device.</b> ${W > 0 ? `The channel is about ${fmtL(W)} wide. ` : ''}${tmd ? `With a mean free path below a nanometre, MoS₂ is as far from ballistic as a transistor can be: every result here is diffusive, and no correction is needed.` : d.enc ? `Between hBN the mean free path set by impurities and phonons alone would be about a micrometre${W > 0 ? `, more than the width of the channel` : ''}. The simulation therefore adds the edge scattering as one more resistivity, ${m(R`ρ_\text{size} = h / (2 e^2 k_F W)`)} (the mean free path cannot exceed the width), which is why this chip's mobility is well below 100,000 cm²/Vs. The device is partly ballistic.` : `On oxide the mean free path is tens of nanometres${W > 0 ? `, far below the ${fmtL(W)} of the channel` : ''}: the transport is diffusive and the size of the device does not matter. Build the same shape from hBN/graphene/hBN and it does.`} What the simulation does not contain are the effects that only a truly ballistic device shows: carriers focused by a magnetic field, a bend resistance that turns negative, steps of ${m(R`e^2/h`)} in the conductance of a narrow constriction.</p>
    <p>What ballistic carriers do can be followed one trajectory at a time, as the TranSim program does for real device shapes. A toy version:</p>
    ${simBox('hallbar', 'ballistic carriers in a Hall bar', `${range('B', 'Magnetic field', -1, 1, 0.02, 0)}${readout('rc', '')}`,
      `No scatterers at all: the carriers fly from the source until they hit a contact, bouncing off the edges like billiard balls. Without a field most go straight to the drain. A magnetic field bends every path into an arc of the cyclotron radius, pushing the carriers towards one edge: one side contact then collects more than the other, which is the Hall effect seen one electron at a time. In a strong field the carriers skip along a single edge. Reverse the field and they take the other side.`)}`);

  // beyond
  out.push(`<h3 class="thstep"><span class="thnum">+</span>What the simulation adds to this</h3>`);
  out.push(tmd ? `<p>The straight line of step 5 is the backbone of the simulation, and <b>The model</b> card lists what it adds:</p>
    <ul><li><b>The channel does not switch off abruptly.</b> Below threshold a few electrons are still thermally excited into the band, and their number falls exponentially: on a logarithmic scale the current drops by a decade for every "subthreshold swing" of gate voltage. 60 mV per decade is the best possible at room temperature; traps at the interface make it much more.</li>
    <li><b>The mobility has several limits</b> that add up (Matthiessen's rule: the collision rates ${m('1/τ')} of independent mechanisms add): charged impurities, the lattice vibrations of MoS₂ and of the dielectric, defects.</li>
    <li><b>The contacts follow the gate</b>, as in step 8.</li>
    <li><b>The device is not a rectangle</b>: the current spreads, which the finite-element model computes.</li></ul>`
  : `<p>The V shape of step 5 is the backbone of the simulation, and <b>The model</b> card lists what it adds:</p>
    <ul><li><b>The conductivity never reaches zero.</b> At the Dirac point the charge breaks up into puddles of electrons and holes${d.enc ? ', and at room temperature heat alone excites some of both' : ''}: a minimum conductivity of about ${m('4e^2/h')}${d.enc ? ' or more' : ''} remains.</li>
    <li><b>The Fermi level costs voltage.</b> Raising ${EF} takes a little of the gate voltage (the quantum capacitance), a small correction with a thick dielectric.</li>
    <li><b>The mobility has several limits</b> that add up (Matthiessen's rule: the collision rates ${m('1/τ')} of independent mechanisms add): charged impurities, roughness, the lattice vibrations of the dielectric and of the graphene itself${d.enc ? ', and the edges of the channel (step 10)' : ''}.</li>
    <li><b>The metal dopes the graphene</b> next to a contact, and <b>the device is not a rectangle</b>: the current spreads, which the finite-element model computes.</li></ul>`);
  out.push(`<div class="actions"><button class="btn primary" data-close>Close</button></div>`);
  void V0t;
  return out.join('\n');
}
