// The fractured correction on a large GDS, one thread in Node: time per stage, fragment and point
// counts, and memory (heap + typed arrays) — for discussing what a user waits for and why.
//   node --max-old-space-size=16000 test/probe-frac-big.mjs "<file.gds>" [precision nm] [range full|long] [region x1,y1,x2,y2 in µm, or 'centre:<side µm>']
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrectAsync } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
const lib = readGds(fs.readFileSync(process.argv[2])).library;
const opts = { sampleNm: +(process.argv[3] || 25), range: process.argv[4] || 'full', fit: 'contour' };
if (process.argv[5]) {
  const a = process.argv[5];
  if (a.startsWith('centre:')) { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; const { createEngine } = await import('../src/core/exposure/engine.js'); const b = createEngine({ library: lib, psf: demoProject().psf }).bbox; const h = 500 * +a.slice(7), cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2; opts.region = { x1: cx - h, y1: cy - h, x2: cx + h, y2: cy + h }; }
  else { const [x1, y1, x2, y2] = a.split(',').map((v) => 1000 * +v); opts.region = { x1, y1, x2, y2 }; }
  console.log('region', JSON.stringify(opts.region));
}
const mb = () => { const m = process.memoryUsage(); return `heap ${(m.heapUsed / 1e6).toFixed(0)} MB + buffers ${(m.arrayBuffers / 1e6).toFixed(0)} MB, rss ${(m.rss / 1e6).toFixed(0)} MB`; };
let peak = 0; const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
console.log('start:', mb());
const t0 = performance.now(); let last = '', lastT = t0;
const r = await fractureCorrectAsync({ library: lib, psf: demoProject().psf }, opts, (p) => {
  if (p.stage !== last) { const now = performance.now(); console.log(`  ${((now - t0) / 1000).toFixed(1).padStart(6)} s  stage ${p.stage}  (${mb()})`); last = p.stage; lastT = now; }
});
clearInterval(iv);
console.log(`done in ${((performance.now() - t0) / 1000).toFixed(1)} s; peak rss ${(peak / 1e6).toFixed(0)} MB; ${mb()}`);
console.log('stats:', JSON.stringify(r.stats).slice(0, 600));
if (process.env.WORST) {
  const w = r.controls.map((c) => ({ ...c, e: c.got / c.want - 1 })).sort((a, b) => Math.abs(b.e) - Math.abs(a.e)).slice(0, +process.env.WORST);
  for (const c of w) console.log(`  ${c.kind.padEnd(8)} (${(c.x / 1000).toFixed(3)}, ${(c.y / 1000).toFixed(3)}) µm  want ${c.want.toFixed(1)} got ${c.got.toFixed(1)} write ${c.write.toFixed(1)} base ${c.base.toFixed(1)}`);
  console.log('region stats', JSON.stringify(r.stats.region), 'samples', r.stats.samples, 'points?', r.stats.points);
}
