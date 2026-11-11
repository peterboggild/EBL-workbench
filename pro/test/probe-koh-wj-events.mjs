// Wulff–Jaccodine events: two openings joining under a mask stripe, an RIE trench (convex corners),
// the sample edge — against the level set.   node test/probe-koh-wj-events.mjs
import { buildCase, METHODS, measure } from '../tools/koh-proto/cases.js';

const cases = [
  ['(100) <100>: two 300 nm openings, 300 nm stripe between, 400 nm → the stripe is undercut through (join)', { surface: '100', flat: '110', azimuth: 45, open: 300, gap: 300, depth100: 400 }],
  ['(100) <110>: two 300 nm openings, 100 nm stripe, 300 nm', { surface: '100', flat: '110', azimuth: 0, open: 300, gap: 100, depth100: 300 }],
  ['(100) <110>: RIE trench 200 nm deep under a 400 nm opening, then 150 nm KOH', { surface: '100', flat: '110', azimuth: 0, open: 400, trench: 200, depth100: 150 }],
  ['(100) <100>: RIE trench 200 nm, then 150 nm KOH', { surface: '100', flat: '110', azimuth: 45, open: 400, trench: 200, depth100: 150 }],
  ['(100) <110>: 300 nm slot, 2000 nm (long over-etch)', { surface: '100', flat: '110', azimuth: 0, open: 300, depth100: 2000 }],
  ['(100) <100>: 300 nm slot, 1200 nm, narrow sample (reaches the edge)', { surface: '100', flat: '110', azimuth: 45, open: 300, depth100: 1200 }],
];
for (const [name, p] of cases) {
  const c = buildCase(p);
  console.log(`\n${name}   (${c.W} × ${c.H} voxels)`);
  let ref = null;
  for (const k of ['levelset', 'wulff']) {
    const t0 = Date.now(); let r;
    try { r = METHODS[k].run(c.S); } catch (e) { console.log(`  ${k.padEnd(9)} ERROR ${e.message}\n${e.stack.split('\n').slice(1, 3).join('\n')}`); continue; }
    const ms = Date.now() - t0;
    if (!r) { console.log(`  ${k.padEnd(9)} declined`); continue; }
    const m = measure(c, r.mask);
    let n = 0, diff = 0; for (let i = 0; i < r.mask.length; i++) { n += r.mask[i]; if (ref && r.mask[i] !== ref[i]) diff++; }
    if (!ref) ref = r.mask;
    console.log(`  ${k.padEnd(9)} max depth ${String(m.maxD).padStart(5)} nm  wall ${m.ang.toFixed(1).padStart(5)}°  undercut ${String(m.uc).padStart(5)} nm  etched ${String(n).padStart(6)}  ${ref === r.mask ? '' : 'differs ' + diff}  ${ms} ms  ${r.steps} ${k === 'wulff' ? 'events, ' + r.facets + ' facets, ' + r.fronts.length + ' front(s)' : 'steps'}`);
  }
}
