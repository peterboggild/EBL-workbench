// Gate G5J — KOH in a 2D cut by the Wulff–Jaccodine construction (core/fab/kohwj.js, prototype
// 2026-10-06): exact facets, events instead of time steps. Checked against the analytic answers the
// level set approximates (g5i) and against the level set itself.   node test/g5j-kohwj.js
import { check, section, summary } from './lib.js';
import { buildCase, METHODS, measure } from '../tools/koh-proto/cases.js';
import { dirLabel } from '../src/core/fab/crystal.js';

const run = (p) => { const c = buildCase(p), t0 = Date.now(), r = METHODS.wulff.run(c.S); return { c, r, ms: Date.now() - t0, m: measure(c, r.mask) }; };
const planes = (c, f) => {
  const B = c.S.basis, out = [];
  for (let i = 0; i + 1 < f.length; i++) {
    const dx = f[i + 1][0] - f[i][0], dy = f[i + 1][1] - f[i][1], l = Math.hypot(dx, dy);
    if (l < 0.5) continue;
    const nx = -dy / l, ny = dx / l;
    out.push({ p: dirLabel([0, 1, 2].map((a) => nx * B.x[a] - ny * B.up[a])), l, ang: (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI });
  }
  return out;
};
const fam = (s) => { const v = s.replace(/[[\]-]/g, '').trim().split(/\s+/).map(Number).sort(); return v.join(''); };

section('(100) wafer');
{
  const a = run({ surface: '100', flat: '110', azimuth: 0, open: 500, depth100: 250 });
  const P = planes(a.c, a.r.fronts[0]);
  check('slot along <110>: exactly {111} / (100) / {111}, walls at 54.74°', P.length === 3 && fam(P[0].p) === '111' && fam(P[1].p) === '001' && fam(P[2].p) === '111' && Math.abs(P[0].ang - 54.7356) < 0.01, P.map((q) => `${q.p} ${q.ang.toFixed(3)}° ${q.l.toFixed(0)} nm`).join(' · '));
  check('…250 nm deep, no undercut beyond R(111)·t', a.m.maxD === 250 && a.m.uc <= 10, `depth ${a.m.maxD}, undercut ${a.m.uc}`);
  const b = run({ surface: '100', flat: '110', azimuth: 45, open: 500, depth100: 250 });
  check('slot along <100>: vertical {100} walls, undercut = depth (250 nm)', b.m.uc === 250 && Math.abs(b.m.ang - 90) < 0.5 && b.r.facets === 3, `undercut ${b.m.uc}, wall ${b.m.ang.toFixed(1)}°, ${b.r.facets} facets`);
  const v = run({ surface: '100', flat: '110', azimuth: 0, open: 300, depth100: 400 }), v2 = run({ surface: '100', flat: '110', azimuth: 0, open: 300, depth100: 2000 });
  const tipOf = (f) => Math.max(...f.map((p) => p[1])) - 60;
  // the V closes at w/2·tan 54.74° = 212.13 nm, and its {111} walls themselves recede by R(111)·t the whole
  // time, which puts the tip R(111)·t / cos 54.74° deeper
  const want = 212.13 + (v.c.S.model.nmPerS['111'] * v.c.S.timeS) / Math.cos((54.7356 * Math.PI) / 180);
  check(`300 nm slot: the V tip at 212.13 nm + R(111)·t / cos 54.74° = ${want.toFixed(2)} nm (facet geometry, not voxels)`, Math.abs(tipOf(v.r.fronts[0]) - want) < 0.05, `tip ${tipOf(v.r.fronts[0]).toFixed(2)} nm`);
  check('…over-etched to 2 µm of (100) it creeps only at R(111)·√3 (< 240 nm)', tipOf(v2.r.fronts[0]) < 240 && v2.r.facets === 2, `tip ${tipOf(v2.r.fronts[0]).toFixed(1)} nm, ${v2.r.facets} facets`);
  check('…in tens of milliseconds, not seconds', v2.ms < 500, `${v2.ms} ms (the level set takes ~10 s)`);
}
section('Other wafers');
{
  const c = run({ surface: '110', flat: '1-12', azimuth: 90, open: 300, depth100: 250 });
  const want = (250 * 1.455) / 0.797;
  check('(110), trench along <112>: vertical {111} walls, depth at the (110) rate', Math.abs(c.m.maxD - want) <= 4 && Math.abs(c.m.ang - 90) < 0.5 && c.m.uc === 0, `depth ${c.m.maxD} (${want.toFixed(0)}), wall ${c.m.ang.toFixed(1)}°`);
  const e = run({ surface: '111', flat: '1-10', azimuth: 0, open: 500, depth100: 250 });
  check('(111) wafer: a few nm deep', e.m.maxD <= 4, `${e.m.maxD} nm (sliver under the mask: ${e.m.uc} nm, one voxel thick — see DESIGN)`);
}
section('Events');
{
  const s = run({ surface: '100', flat: '110', azimuth: 45, open: 300, gap: 300, depth100: 400 });
  check('two openings along <100>: the undercuts meet under the stripe, one front of three facets', s.r.fronts.length === 1 && s.r.facets === 3 && s.m.uc === 400, `${s.r.fronts.length} front(s), ${s.r.facets} facets, undercut ${s.m.uc}`);
  const t = run({ surface: '100', flat: '110', azimuth: 0, open: 400, trench: 200, depth100: 150 });
  const P = planes(t.c, t.r.fronts[0]);
  check('RIE trench then KOH: the convex top corners are cut back to {111}, 140 nm under the mask', t.m.uc >= 130 && t.m.uc <= 150 && fam(P[0].p) === '111', `undercut ${t.m.uc}, ${P.map((q) => q.p).join(' ')}`);
  const lv = METHODS.levelset.run(t.c.S);
  let diff = 0, n = 0; for (let i = 0; i < lv.mask.length; i++) { n += lv.mask[i]; if (lv.mask[i] !== t.r.mask[i]) diff++; }
  check('…and agrees with the level set to within a few % of the etched voxels', diff / n < 0.06, `${diff} of ${n} voxels differ`);
  // a 1 µm sample: the <100> undercut (≈ the depth) reaches both edges at 350 nm, the walls leave on the
  // edges and the bottom goes on to the full depth (g5k's flow in the page: it stopped at 350 nm once)
  const edge = run({ surface: '100', flat: '110', azimuth: 45, open: 300, depth100: 399, L: 1000, tempC: 70 });
  check('fronts that reach the sample edges: the walls leave on them, the bottom reaches the full depth', Math.abs(edge.m.maxD - 399) <= 2 && edge.r.facets === 1, `depth ${edge.m.maxD}, ${edge.r.facets} facet(s)`);
  const edge2 = run({ surface: '100', flat: '110', azimuth: 0, open: 300, depth100: 1500, L: 700 });
  const want2 = 212.13 + (edge2.c.S.model.nmPerS['111'] * edge2.c.S.timeS) / Math.cos((54.7356 * Math.PI) / 180);
  check(`…and along <110> (the {111} walls never reach them): a V as usual, tip ${want2.toFixed(2)} nm`, Math.abs(Math.max(...edge2.r.fronts[0].map((p) => p[1])) - 60 - want2) < 0.05, `tip ${(Math.max(...edge2.r.fronts[0].map((p) => p[1])) - 60).toFixed(2)} nm`);
}
process.exitCode = summary('G5J Wulff–Jaccodine KOH') ? 1 : 0;
