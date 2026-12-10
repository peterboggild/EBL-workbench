// Gate G24 (2026-12-10) — the fractured correction per exposure (Peter, SQUID project: "fracture removed all
// structures"). Two e-beam layers crossing (a junction: arm on 2/0, arm on 3/0) are two exposures in two
// resists (layer.exposure 1 and 2). Corrected together, the second layer counted the first one's arm as
// written where they cross — no fragment there, so Fab Studio never exposed the crossing — and overlaps
// were healed across layers before the fracture began. Now each exposure is corrected alone (healed within
// itself when asked) and the results merged; layers of ONE exposure are still corrected together.
//   1 both exposures keep their whole drawn area, the crossing included;
//   2 an exposure's doses are those of that exposure corrected on its own (the other is not seen);
//   3 the merged dose classes are consistent (each fragment's class holds its dose);
//   4 two layers in one exposure (the default): one run, the crossing a joint as before;
//   5 one exposure: the single path, overlaps healed once when the app asks (heal: true), not otherwise;
//   6 a region that holds nothing of one exposure: it gets quick long-range doses and stays in the data.
import { check, section, summary } from './lib.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';

const um = (v) => v * 1000;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };
const project = (lib) => ({ library: lib, psf: PSF });
// arms: vertical 0.5 × 20 µm on 2/0, horizontal 8 × 0.5 µm on 3/0, crossing at the origin; 3/0 is a
// second exposure unless `one` (both layers in exposure 1)
function junction({ v = true, h = true, one = false } = {}) {
  const lib = makeLibrary('JUNC'), top = lib.cells[lib.top];
  if (!lib.layers.some((l) => l.key === '3/0')) lib.layers.push({ key: '3/0', name: 'Junction 2', color: '#d6532f', visible: true, purpose: 'exposure' });
  if (!one) lib.layers.find((l) => l.key === '3/0').exposure = 2;
  if (v) top.shapes.push(makeRect(0, 0, um(0.25), um(10), 300, '2/0'));
  if (h) top.shapes.push(makeRect(0, 0, um(4), um(0.25), 300, '3/0'));
  return lib;
}
// every shape of a writing library, in world coordinates (translations only, as the writing data is)
function flat(lib) {
  const out = [];
  const walk = (name, ox, oy, depth) => {
    const c = lib.cells[name];
    if (!c || depth > 16) return;
    for (const s of c.shapes) out.push({ ...s, wp: s.pts.map(([x, y]) => [x + (s.cx || 0) + ox, y + (s.cy || 0) + oy]) });
    for (const r of c.refs || []) for (let i = 0; i < (r.cols || 1); i++) for (let j = 0; j < (r.rows || 1); j++)
      walk(r.cell, ox + r.x + i * r.colStep[0] + j * r.rowStep[0], oy + r.y + i * r.colStep[1] + j * r.rowStep[1], depth + 1);
  };
  walk(lib.top, 0, 0, 0);
  return out;
}
const area = (p) => Math.abs(p.reduce((a, [x, y], i) => { const [u, w] = p[(i + 1) % p.length]; return a + x * w - u * y; }, 0)) / 2;
const inside = (p, x, y) => { let w = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) w = !w; } return w; };
const layerArea = (S, L) => S.filter((s) => s.layer === L).reduce((a, s) => a + area(s.wp), 0);
const covers = (S, L, x, y) => S.some((s) => s.layer === L && inside(s.wp, x, y));
const doses = (S, L) => S.filter((s) => s.layer === L).map((s) => s.writeDose).sort((a, b) => a - b);
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

for (const [label, opts] of [['full PSF', {}], ['long range only', { range: 'long' }]]) {
  section(`1–3 A junction of two exposures (${label})`);
  const r = fractureCorrect(project(junction()), opts), S = flat(r.library);
  const A2 = um(0.5) * um(20), A3 = um(8) * um(0.5);
  check('corrected per exposure: two runs', r.stats.exposures?.length === 2, JSON.stringify(r.stats.exposures?.map((l) => [l.exposure, l.layers])));
  check('layer 2/0 keeps its whole area', rel(layerArea(S, '2/0'), A2) < 1e-6, `${(layerArea(S, '2/0') / 1e6).toFixed(4)} µm² vs ${(A2 / 1e6).toFixed(4)}`);
  check('layer 3/0 keeps its whole area (before: the crossing was missing)', rel(layerArea(S, '3/0'), A3) < 1e-6, `${(layerArea(S, '3/0') / 1e6).toFixed(4)} µm² vs ${(A3 / 1e6).toFixed(4)}`);
  check('both layers have a fragment at the crossing', covers(S, '2/0', 1, 1) && covers(S, '3/0', 1, 1));
  const alone3 = flat(fractureCorrect(project(junction({ v: false })), opts).library), alone2 = flat(fractureCorrect(project(junction({ h: false })), opts).library);
  const same = (a, b) => a.length === b.length && a.every((v, i) => rel(v, b[i]) < 1e-9);
  check('layer 3/0\'s doses are those of 3/0 corrected alone', same(doses(S, '3/0'), doses(alone3, '3/0')), `${doses(S, '3/0').length} vs ${doses(alone3, '3/0').length} fragments`);
  check('layer 2/0\'s doses are those of 2/0 corrected alone', same(doses(S, '2/0'), doses(alone2, '2/0')));
  const bad = S.filter((s) => !(s.doseClass >= 0 && s.doseClass < r.classes.length) || rel(r.classes[s.doseClass], s.writeDose) > 1e-9);
  check('every fragment\'s dose class holds its dose (classes merged layer after layer)', bad.length === 0, `${bad.length} of ${S.length} off; ${r.classes.length} classes`);
  const L = r.stats.exposures;
  check('… each layer\'s classes are its own range', L[0].classes[0] === 0 && L[0].classes[1] === L[1].classes[0] && L[1].classes[1] === r.classes.length, JSON.stringify(L.map((l) => l.classes)));
}

section('4 Two layers in one exposure (the default): corrected together, as before');
{
  const r = fractureCorrect(project(junction({ one: true })), { range: 'long', heal: true }), S = flat(r.library);
  check('one run: no per-exposure statistics', !r.stats.exposures);
  check('the crossing is a joint of the two layers (written once, by one of them)', (r.stats.kinds.joint || 0) > 0 && !(covers(S, '2/0', 1, 1) && covers(S, '3/0', 1, 1)), JSON.stringify(r.stats.kinds));
  check('… and the result says the two layers overlap in one exposure (the hint to split them)', r.stats.crossLayer?.places === 1 && r.stats.crossLayer.pairs[0] === '2/0 + 3/0', JSON.stringify(r.stats.crossLayer));
  const r2 = fractureCorrect(project(junction()), { range: 'long', heal: true });
  check('two exposures: no such note', !r2.stats.crossLayer);
}

section('5 One exposure: the single path; overlaps within it healed when the app asks');
{
  const lib = makeLibrary('ONE'), top = lib.cells[lib.top];
  top.shapes.push(makeRect(0, 0, um(2), um(2), 300, '2/0'), makeRect(um(1), 0, um(2), um(2), 300, '2/0'));   // x −2…2 and −1…3: overlap 3 × 4 µm, union 5 × 4
  const r = fractureCorrect(project(lib), { range: 'long', heal: true }), S = flat(r.library);
  check('no per-exposure statistics for one exposure', !r.stats.exposures);
  check('heal: true — the overlap is written once (area of the union)', rel(layerArea(S, '2/0'), um(5) * um(4)) < 1e-6, `${(layerArea(S, '2/0') / 1e6).toFixed(3)} µm² vs 20`);
  const raw = flat(fractureCorrect(project(lib), { range: 'long' }).library);
  check('without it the layout is taken as given (the core\'s own callers)', layerArea(raw, '2/0') > um(5) * um(4) * 1.01, `${(layerArea(raw, '2/0') / 1e6).toFixed(3)} µm²`);
}

section('6 A region holding nothing of one exposure');
{
  // the region on the vertical arm's far end (y 8–9.5 µm); the horizontal arm (y ±0.25 µm) is outside it with its halo
  const r = fractureCorrect(project(junction()), { region: { x1: -um(0.5), y1: um(8), x2: um(0.5), y2: um(9.5) }, halo: 1000 }), S = flat(r.library);
  const L3 = r.stats.exposures?.find((l) => l.exposure === 2);
  check('exposure 2 (3/0) falls back to quick long-range doses', L3 && L3.quickFallback === true && L3.method === 'quick-lr', JSON.stringify(L3));
  check('… and is still in the writing data, whole', rel(layerArea(S, '3/0'), um(8) * um(0.5)) < 1e-6);
  check('exposure 1 (2/0) is corrected in the region', r.stats.exposures?.find((l) => l.exposure === 1)?.method !== 'quick-lr');
  let threw = null; try { fractureCorrect(project(junction()), { region: { x1: um(50), y1: um(50), x2: um(51), y2: um(51) } }); } catch (e) { threw = e.message; }
  check('a region holding nothing at all still says so', threw && /contains no part/.test(threw), threw);
}
process.exitCode = summary('G24 fractured correction per exposure') ? 1 : 0;
