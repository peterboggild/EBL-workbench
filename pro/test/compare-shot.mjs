// A cut through a row of L's on the heavy pattern: design, uncorrected, control-point fit, contour fit.
// Writes test/out/compare-cut.json and compare-cut.html (an SVG chart in the Exposure tab's style).
//   node test/compare-shot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { SIMS_DIR } from './lib.js';
import { demoProject } from '../src/core/project.js';

const lib = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const top = lib.cells[lib.top];
const Ls = top.shapes.filter((s) => s.kind === 'poly' && s.pts.length === 7);
const L = Ls[Math.floor(Ls.length / 2)];
const ys = L.pts.map((p) => p[1] + L.cy), xs = L.pts.map((p) => p[0] + L.cx);
const yc = Math.max(...ys) - 50, x0 = Math.min(...xs) - 1200, x1 = Math.min(...xs) + 1600;
const DEMO = process.env.PSF !== 'mc';
const psf = DEMO ? demoProject().psf : JSON.parse(fs.readFileSync(path.join(process.env.TEMP || '.', 'ebw-mcpsf.json'), 'utf8'));
const TAG = DEMO ? 'default' : 'mc';
const project = { library: lib, psf };
const T = L.dose, NOM = 600;
const pts = []; for (let x = x0; x <= x1; x += 2) pts.push([x, yc]);
const scale = (v) => Array.from(v, (d) => +(d / T * NOM).toFixed(2));
const eng0 = createEngine(project);
const out = { x: pts.map((p) => +((p[0] - x0) / 1000).toFixed(4)), design: scale(eng0.doseAt(pts, 'designed')), uncorrected: scale(eng0.doseAt(pts, 'delivered')) };
for (const [k, opts] of [['control', { fit: 'control' }], ['contour', {}]]) {
  const t0 = Date.now();
  const w = fractureCorrect(project, opts);
  out[k] = scale(createEngine({ library: w.library, psf }).doseAt(pts, 'delivered'));
  out[k + 'Seconds'] = Math.round((Date.now() - t0) / 1000);
  console.log(k, out[k + 'Seconds'], 's');
}
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'compare-cut-' + TAG + '.json'), JSON.stringify(out));
// chart
const W = 1400, H = 520, pl = 70, pr = 20, pt = 50, pb = 50;
const ymax = 900, X = (v) => pl + (v / out.x.at(-1)) * (W - pl - pr), Y = (v) => H - pb - (v / ymax) * (H - pt - pb);
const line = (arr, col, dash = '', w = 2) => `<polyline fill="none" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${arr.map((v, i) => `${X(out.x[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
let grid = '';
for (let v = 0; v <= ymax; v += 150) grid += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eee"/><text x="${pl - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="13" fill="#555">${v}</text>`;
for (let v = 0; v <= out.x.at(-1) + 1e-9; v += 0.5) grid += `<text x="${X(v)}" y="${H - pb + 20}" text-anchor="middle" font-size="13" fill="#555">${v.toFixed(1)}</text>`;
const leg = [['#2a7', 'design (600)'], ['#999', 'uncorrected'], ['#d33', `control points (${out.controlSeconds} s)`], ['#000', `contour fit (${out.contourSeconds} s)`]]
  .map(([c, t], i) => `<rect x="${pl + 10 + i * 260}" y="16" width="22" height="4" fill="${c}"/><text x="${pl + 38 + i * 260}" y="22" font-size="14">${t}</text>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="system-ui">${grid}
<line x1="${pl}" x2="${W - pr}" y1="${Y(300)}" y2="${Y(300)}" stroke="#2aa" stroke-dasharray="3 4"/>
${line(out.design, '#2a7', '', 1.5)}${line(out.uncorrected, '#999', '6 4', 1.5)}${line(out.control, '#d33', '', 1.8)}${line(out.contour, '#000', '', 2.2)}${leg}
<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="13" fill="#333">distance along the cut through the L bars (µm) — heavy pattern, ${DEMO ? "default PSF (α 8.1 nm, β 31.2 µm, η 0.70)" : "Monte Carlo PSF 100 keV PMMA/Si"}, delivered dose µC/cm²</text></svg>`;
fs.writeFileSync(path.join(dir, 'compare-cut-' + TAG + '.html'), `<!doctype html><html><body style="margin:0;background:#fff">${svg}</body></html>`);
console.log('written', dir);
