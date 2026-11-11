// One-off demonstration (2026-10-02): fractured proximity correction of the 2024 course's
// "test pattern heavy.gds" with Beamfox's own PSF, next to Beamfox's correction of the same file.
// Writes four dose rasters as PNG plus a page that lays them out with labels and colour bars.
//   node test/demo-heavy-pec.mjs <heavy.gds> <heavy_pec.gds> <heavy_pec.txt> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { readGds, parseDoseTable } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { defaultPsfSettings } from '../src/core/project.js';
import { cmapFn } from '../src/ui/colormaps.js';

const [gdsPath, pecPath, tablePath, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const NOM = 100;
// "10855 Beamfox Settings.json": triple Gaussian, α 1.98 nm, β 1.626 µm, η 0.795, γ 1.620 µm, ν 0.198
const psf = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };

const design = readGds(fs.readFileSync(gdsPath), { nominalDose: NOM }).library;
const beamfox = readGds(fs.readFileSync(pecPath), { nominalDose: NOM, doseTable: parseDoseTable(fs.readFileSync(tablePath, 'utf8')) }).library;
const project = { library: design, psf };

let t = Date.now();
const pec = fractureCorrect(project, {}, (p) => { if (p.stage === 'fractured') console.log(`  fractured: ${p.fragments} fragments`); });
const st = pec.stats;
console.log(`correction: ${st.fragments} fragments, ${st.iterations} iterations, converged ${st.converged}, worst error after ${pec.classes.length} classes ${(100 * st.maxErrQuant).toFixed(2)} %, doses ${st.doseRange.map((d) => d.toFixed(0)).join('–')} µC/cm², ${((Date.now() - t) / 1000).toFixed(1)} s`);

// one grid over the pattern for all four maps
const eD = createEngine(project), bb = eD.bbox, pad = 3000;
const W = 900, dx = (bb.x2 - bb.x1 + 2 * pad) / W, H = Math.ceil((bb.y2 - bb.y1 + 2 * pad) / dx);
const grid = { x0: bb.x1 - pad, y0: bb.y1 - pad, dx, nx: W, ny: H };
const ras = (proj, field) => { const t0 = Date.now(); const r = createEngine(proj).raster(grid, field); console.log(`  raster ${field}: ${((Date.now() - t0) / 1000).toFixed(1)} s`); return r; };
const maps = {
  uncorrected: ras(project, 'delivered'),
  ours_write: ras({ library: pec.library, psf }, 'write'),
  beamfox_write: ras({ library: beamfox, psf }, 'write'),
  ours_delivered: ras({ library: pec.library, psf }, 'delivered'),
  beamfox_delivered: ras({ library: beamfox, psf }, 'delivered'),
};

// PNG writer (RGB, no dependencies); rows flipped so y is up
function png(file, data, lo, hi, cmap, blankZero) {
  const f = cmapFn(cmap), raw = Buffer.alloc((W * 3 + 1) * H);
  for (let j = 0; j < H; j++) {
    const row = H - 1 - j; raw[row * (W * 3 + 1)] = 0;
    for (let i = 0; i < W; i++) {
      const v = data[j * W + i], o = row * (W * 3 + 1) + 1 + i * 3;
      const c = blankZero && !(v > 0) ? [255, 255, 255] : f((v - lo) / (hi - lo));
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const chunk = (type, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const tb = Buffer.concat([Buffer.from(type), body]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(tb) >>> 0); return Buffer.concat([len, tb, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(path.join(outDir, file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
const WLO = 70, WHI = 400, DLO = 0, DHI = 110;
png('ours_write.png', maps.ours_write, WLO, WHI, 'turbo', true);
png('beamfox_write.png', maps.beamfox_write, WLO, WHI, 'turbo', true);
png('uncorrected.png', maps.uncorrected, DLO, DHI, 'magma', false);
png('ours_delivered.png', maps.ours_delivered, DLO, DHI, 'magma', false);
png('beamfox_delivered.png', maps.beamfox_delivered, DLO, DHI, 'magma', false);

// how even is the delivered dose inside the features? (target = nominal inside, ½ at edges)
const inside = createEngine(project).raster(grid, 'designed');
const stats = (d) => { const v = []; for (let k = 0; k < d.length; k++) if (inside[k] > 0.99 * NOM) v.push(d[k] / NOM); v.sort((a, b) => a - b); const q = (p) => v[Math.floor(p * (v.length - 1))]; return { p05: q(0.05), p50: q(0.5), p95: q(0.95) }; };
const S = { uncorrected: stats(maps.uncorrected), ours: stats(maps.ours_delivered), beamfox: stats(maps.beamfox_delivered) };
for (const [k, s] of Object.entries(S)) console.log(`  delivered/target inside features, ${k}: 5 % ${s.p05.toFixed(3)}, median ${s.p50.toFixed(3)}, 95 % ${s.p95.toFixed(3)}`);
fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify({ pec: { ...st, classes: pec.classes.length }, grid: { W, H, nmPerPx: dx, um: [(W * dx / 1000).toFixed(0), (H * dx / 1000).toFixed(0)] }, S, scales: { WLO, WHI, DLO, DHI } }, null, 1));

// page: two rows (writing dose, delivered dose), colour bars, captions
const bar = (cm, lo, hi) => { const f = cmapFn(cm); return `<div class="bar" style="background:linear-gradient(90deg,${Array.from({ length: 11 }, (_, k) => { const c = f(k / 10); return `rgb(${c.map(Math.round).join(',')})`; }).join(',')})"></div><div class="ticks"><span>${lo}</span><span>${(lo + hi) / 2}</span><span>${hi} µC/cm²</span></div>`; };
const fig = (img, title, sub) => `<figure><img src="${img}"><figcaption><b>${title}</b><br>${sub}</figcaption></figure>`;
const pct = (s) => `inside features: median ${(100 * s.p50).toFixed(1)} %, 5–95 % ${(100 * s.p05).toFixed(1)}–${(100 * s.p95).toFixed(1)} % of target`;
fs.writeFileSync(path.join(outDir, 'index.html'), `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px 28px;font:15px/1.4 system-ui;background:#fff;color:#111;width:${3 * 470 + 60}px}
h1{font-size:22px;margin:0 0 4px} .lede{color:#555;margin:0 0 16px}
.row{display:flex;gap:20px;margin-bottom:6px} figure{margin:0;width:470px} img{width:470px;display:block;border:1px solid #ddd;image-rendering:auto}
figcaption{font-size:13px;color:#333;margin-top:4px} .bar{height:12px;width:470px;border:1px solid #ccc;margin-top:6px} .ticks{display:flex;justify-content:space-between;font-size:12px;color:#555;width:470px}
h2{font-size:16px;margin:14px 0 6px}</style>
<h1>Fractured proximity correction · test pattern heavy.gds (6 090 shapes)</h1>
<p class="lede">PSF from Beamfox's settings for this course (triple Gaussian, α 2 nm, β 1.63 µm, η 0.80, γ 1.62 µm, ν 0.20). Nominal 100 µC/cm². Field ${(W * dx / 1000).toFixed(0)} × ${(H * dx / 1000).toFixed(0)} µm. Workbench: ${st.fragments.toLocaleString()} fragments, ${pec.classes.length} dose classes, ${st.iterations} iterations, worst control-point error ${(100 * st.maxErrQuant).toFixed(1)} % after rounding to classes.</p>
<h2>Writing dose (what the machine is told)</h2>
<div class="row">${fig('ours_write.png', 'EBL Workbench, fractured correction', `${st.doseRange.map((d) => d.toFixed(0)).join('–')} µC/cm²`)}${fig('beamfox_write.png', 'Beamfox, same file (2024)', 'its own fracturing and dose classes')}<div style="width:470px;align-self:center">${bar('turbo', WLO, WHI)}<p style="font-size:13px;color:#555">White = not exposed. Small and isolated features and outer edges get the most dose; the interiors of large, dense areas the least, because their backscatter already supplies the rest.</p></div></div>
<h2>Delivered dose (what the resist receives)</h2>
<div class="row">${fig('uncorrected.png', 'Uncorrected (every shape at 100)', pct(S.uncorrected))}${fig('ours_delivered.png', 'With the Workbench correction', pct(S.ours))}${fig('beamfox_delivered.png', 'With Beamfox\'s correction', pct(S.beamfox))}</div>
${bar('magma', DLO, DHI)}`);
console.log('wrote', outDir);
