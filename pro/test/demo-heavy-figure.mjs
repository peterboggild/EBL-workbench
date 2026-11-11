// Figure for the fractured correction of "test pattern heavy.gds" (run demo after _save: needs
// <dir>/pec.json). Overview: every fragment drawn as a vector, coloured by writing dose. Three zoom
// windows: writing dose (vectors), delivered dose uncorrected and corrected (fine rasters, with
// the 50 % development contour in white).   node test/demo-heavy-figure.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createEngine } from '../src/core/exposure/engine.js';
import { defaultPsfSettings } from '../src/core/project.js';
import { cmapFn } from '../src/ui/colormaps.js';
import { outlineWorld } from '../src/core/geom/shapes.js';

const dir = process.argv[2];
const P = JSON.parse(fs.readFileSync(path.join(dir, 'pec.json'), 'utf8'));
const psf = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };
const NOM = 100, WMAX = 250;   // 100 sits mid-scale; the few doses above 250 show as the top colour

// fragments as flat arrays for the page: [dose, n, x0, y0, x1, y1, …] in nm
const W = P.library, flat = [];
for (const s of W.cells[W.top].shapes) { const pts = outlineWorld(s, 1); flat.push(+(s.writeDose ?? s.dose).toFixed(1), pts.length, ...pts.flat().map(Math.round)); }
if (W.cells[W.top].refs.length) console.log('note: writing library has refs; the overview draws the top cell only');
const design = []; for (const s of P.design.cells[P.design.top].shapes) { const pts = outlineWorld(s, 1); design.push(pts.length, ...pts.flat().map(Math.round)); }
fs.writeFileSync(path.join(dir, 'frags.js'), `window.FR=${JSON.stringify(flat)};window.DS=${JSON.stringify(design)};`);

const windows = [
  { id: 'pad', title: 'Corner of the 74 × 90 µm pad', x1: 16.5, x2: 20.5, y1: 37, y2: 41 },
  { id: 'mix', title: 'Pad edge, 260 nm line, 200 nm squares, block corner', x1: 91.4, x2: 95.4, y1: -10.2, y2: -6.2 },
  { id: 'dense', title: 'Dense 100 nm L-features (the 5 952 edges that do not converge)', x1: -122.2, x2: -120.2, y1: -2.0, y2: 0.2 },
];
const PX = 420;
function png(file, data, nx, ny, lo, hi, cmap, contourAt) {
  const f = cmapFn(cmap), raw = Buffer.alloc((nx * 3 + 1) * ny);
  for (let j = 0; j < ny; j++) {
    const row = ny - 1 - j;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, v = data[k], o = row * (nx * 3 + 1) + 1 + i * 3;
      let c = f((v - lo) / (hi - lo));
      if (contourAt != null) { const s = v >= contourAt; if ((i + 1 < nx && (data[k + 1] >= contourAt) !== s) || (j + 1 < ny && (data[k + nx] >= contourAt) !== s)) c = [255, 255, 255]; }
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const chunk = (t, b) => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); const tb = Buffer.concat([Buffer.from(t), b]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(tb) >>> 0); return Buffer.concat([l, tb, c]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(nx, 0); h.writeUInt32BE(ny, 4); h[8] = 8; h[9] = 2;
  fs.writeFileSync(path.join(dir, file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const eU = createEngine({ library: P.design, psf }), eC = createEngine({ library: P.library, psf });
const info = {};
for (const w of windows) {
  const dx = ((w.x2 - w.x1) * 1000) / PX, ny = Math.round(((w.y2 - w.y1) * 1000) / dx);
  const grid = { x0: w.x1 * 1000, y0: w.y1 * 1000, dx, nx: PX, ny };
  const u = eU.raster(grid, 'delivered'), c = eC.raster(grid, 'delivered');
  png(`${w.id}_unc.png`, u, PX, ny, 0, 1.3 * NOM, 'magma', 0.5 * NOM);
  png(`${w.id}_cor.png`, c, PX, ny, 0, 1.3 * NOM, 'magma', 0.5 * NOM);
  info[w.id] = { ny, dx };
  console.log(`window ${w.id}: ${PX} × ${ny} px at ${dx.toFixed(1)} nm`);
}

const bar = (cm, lo, hi, unit) => { const f = cmapFn(cm); return `<div class="bar" style="background:linear-gradient(90deg,${Array.from({ length: 11 }, (_, k) => `rgb(${f(k / 10).map(Math.round).join(',')})`).join(',')})"></div><div class="ticks"><span>${lo}</span><span>${(lo + hi) / 2}</span><span>${hi} ${unit}</span></div>`; };
const st = P.stats;
const wcell = (w) => `<div class="w"><div class="t">${w.title}</div><canvas class="zc" data-x1="${w.x1}" data-x2="${w.x2}" data-y1="${w.y1}" data-y2="${w.y2}" width="${PX}" height="${info[w.id].ny}"></canvas>
  <img src="${w.id}_unc.png"><img src="${w.id}_cor.png"></div>`;
fs.writeFileSync(path.join(dir, 'figure.html'), `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:22px 26px;font:14px/1.4 system-ui;color:#111;background:#fff;width:1360px}
h1{font-size:21px;margin:0 0 4px}.lede{color:#444;margin:0 0 12px}
#ov{display:block;border:1px solid #ddd}.cols{display:flex;gap:18px;margin-top:14px}.w{width:${PX}px}.w .t{font-weight:600;font-size:13px;height:36px}
.w canvas,.w img{display:block;width:${PX}px;border:1px solid #ddd;margin-bottom:6px}.lab{display:flex;flex-direction:column;justify-content:space-around;font-size:12px;color:#555;width:70px}
.bar{height:11px;width:420px;border:1px solid #ccc;margin-top:4px}.ticks{display:flex;justify-content:space-between;font-size:11px;color:#555;width:420px}.bars{display:flex;gap:40px;margin-top:6px}</style>
<h1>Fractured proximity correction · test pattern heavy.gds</h1>
<p class="lede">6 090 shapes → ${st.fragments.toLocaleString()} fragments in 64 dose classes, ${P.classes[0].toFixed(1)}–${P.classes.at(-1).toFixed(0)} µC/cm² (nominal 100). PSF from the course's Beamfox settings: α 2 nm, β 1.63 µm, η 0.80, γ 1.62 µm, ν 0.20. All control points within 2.6 % except 5 952 edges in the dense 100 nm L-features.</p>
<canvas id="ov" width="1300" height="660"></canvas>
<div class="bars"><div>${bar('turbo', 0, WMAX, 'µC/cm² writing dose (≥ 250 top colour)')}</div><div>${bar('magma', 0, 130, '% of target delivered (white line: 50 %, the developed edge)')}</div></div>
<div class="cols">${windows.map(wcell).join('')}</div>
<p class="lede" style="margin-top:6px">Rows in each window: writing dose per fragment · delivered dose, uncorrected · delivered dose, corrected.</p>
<script src="frags.js"></script><script>
const STOPS=${JSON.stringify(Array.from({ length: 64 }, (_, k) => cmapFn('turbo')(k / 63).map(Math.round)))};
const col=(d)=>{const t=Math.max(0,Math.min(1,d/${WMAX}));const c=STOPS[Math.round(t*63)];return 'rgb('+c.join(',')+')';};
function draw(cv,x1,x2,y1,y2,outline){const g=cv.getContext('2d'),s=cv.width/((x2-x1)*1000),H=cv.height;g.fillStyle='#fff';g.fillRect(0,0,cv.width,H);
 const X=(x)=>(x-x1*1000)*s,Y=(y)=>H-(y-y1*1000)*s;let k=0;while(k<FR.length){const d=FR[k],n=FR[k+1];g.beginPath();for(let i=0;i<n;i++){const x=FR[k+2+2*i],y=FR[k+3+2*i];i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y));}g.closePath();g.fillStyle=col(d);g.fill();k+=2+2*n;}
 if(outline){g.strokeStyle='rgba(0,0,0,.55)';g.lineWidth=1;k=0;while(k<DS.length){const n=DS[k];g.beginPath();for(let i=0;i<n;i++){const x=DS[k+1+2*i],y=DS[k+2+2*i];i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y));}g.closePath();g.stroke();k+=1+2*n;}}}
draw(document.getElementById('ov'),-215,345,-95,190,false);
const ov=document.getElementById('ov').getContext('2d'),S=1300/560;ov.strokeStyle='#e00';ov.lineWidth=2;ov.font='bold 13px system-ui';ov.fillStyle='#e00';
${JSON.stringify(windows)}.forEach((w,i)=>{const x=(w.x1+215)*S,y=660-(w.y2+95)*S;ov.strokeRect(x-6,y-6,(w.x2-w.x1)*S+12,(w.y2-w.y1)*S+12);ov.fillText(String(i+1),x-6,y-10);});
document.querySelectorAll('.zc').forEach((c)=>draw(c,+c.dataset.x1,+c.dataset.x2,+c.dataset.y1,+c.dataset.y2,true));
document.querySelectorAll('.w .t').forEach((t,i)=>t.textContent=(i+1)+'. '+t.textContent);
</script>`);
console.log('figure:', path.join(dir, 'figure.html'));
