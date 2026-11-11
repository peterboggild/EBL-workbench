// Do the repeated shapes sit on regular grids? Per outline: pitch, grid fit, rectangular blocks.
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { outlineWorld } from '../src/core/geom/shapes.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const top = lib.cells[lib.top];
const groups = new Map();
for (const s of top.shapes) {
  const p = outlineWorld(s); let x0 = Infinity, y0 = Infinity;
  for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; }
  const k = s.layer + '|' + (s.dose ?? '') + '|' + p.map(([x, y]) => Math.round((x - x0) * 16) + ',' + Math.round((y - y0) * 16)).join(';');
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push([x0, y0]);
}
const mode = (arr) => { const m = new Map(); for (const v of arr) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]; };
for (const [k, pts] of [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, 8)) {
  const byY = new Map(), byX = new Map();
  for (const [x, y] of pts) { const ky = Math.round(y), kx = Math.round(x); (byY.get(ky) || byY.set(ky, []).get(ky)).push(x); (byX.get(kx) || byX.set(kx, []).get(kx)).push(y); }
  const gx = [], gy = [];
  for (const xs of byY.values()) { xs.sort((a, b) => a - b); for (let i = 1; i < xs.length; i++) gx.push(Math.round(xs[i] - xs[i - 1])); }
  for (const ys of byX.values()) { ys.sort((a, b) => a - b); for (let i = 1; i < ys.length; i++) gy.push(Math.round(ys[i] - ys[i - 1])); }
  const [px, nx] = gx.length ? mode(gx) : [0, 0], [py, ny] = gy.length ? mode(gy) : [0, 0];
  console.log(`${pts.length} copies  ${k.split('|').slice(0, 2).join('|')}  rows ${byY.size} cols ${byX.size}  pitch x ${px} nm (${nx}/${gx.length})  pitch y ${py} nm (${ny}/${gy.length})`);
}
