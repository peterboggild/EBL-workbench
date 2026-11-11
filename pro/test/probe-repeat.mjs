// How repetitive is a layout? Shapes keyed by outline up to translation (and dose, layer).
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { outlineWorld } from '../src/core/geom/shapes.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const top = lib.cells[lib.top];
const t0 = Date.now();
const keys = new Map();
for (const s of top.shapes) {
  const p = outlineWorld(s); let x0 = Infinity, y0 = Infinity;
  for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; }
  const k = s.layer + '|' + (s.dose ?? '') + '|' + p.map(([x, y]) => Math.round((x - x0) * 16) + ',' + Math.round((y - y0) * 16)).join(';');
  keys.set(k, (keys.get(k) || 0) + 1);
}
const counts = [...keys.values()].sort((a, b) => b - a);
console.log(`${top.shapes.length} top shapes, ${keys.size} distinct outlines (${(Date.now() - t0)} ms)`);
console.log('top 10 multiplicities', counts.slice(0, 10).join(' '), ' singletons', counts.filter((c) => c === 1).length);
let cum = 0; for (const [i, c] of counts.entries()) { cum += c; if (i === 9 || i === 99 || i === 999) console.log(`  ${i + 1} most common cover ${(100 * cum / top.shapes.length).toFixed(1)} %`); }
