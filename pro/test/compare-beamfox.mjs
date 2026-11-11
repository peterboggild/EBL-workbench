// Fair comparison with Beamfox on a course pattern (2026-10-02). Same PSF for everything (Beamfox's
// own, from its settings file), and one metric that does not depend on how anyone fractured:
//   edges:     delivered dose at the midpoint of every design edge (the developed edge should
//              pass there: target ½ of nominal); edges shared with a touching shape are skipped
//   interiors: delivered dose at the centre of every design shape (target 1 × nominal)
// Runs: uncorrected · Workbench default · Workbench with Beamfox's limits (floor 0.93, max 4,
// edge equalization) · Beamfox's corrected file with its dose table.
//   node test/compare-beamfox.mjs <design.gds> <beamfox_pec.gds> <beamfox_pec.txt> [out.json]
import fs from 'node:fs';
import { readGds, parseDoseTable } from '../src/core/gds/read.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
const PEC5B_BEAMFOX = { interior: 'band', corners: 'natural', minFactor: 0.93, maxFactor: 4 };
import { createEngine } from '../src/core/exposure/engine.js';
import { defaultPsfSettings } from '../src/core/project.js';
import { bboxWorld, outlineWorld } from '../src/core/geom/shapes.js';

const [gds, pecGds, pecTxt, outJson] = process.argv.slice(2);
const NOM = 100;
const psf = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };
const design = readGds(fs.readFileSync(gds), { nominalDose: NOM }).library;
const shapes = design.cells[design.top].shapes;

// sample points from the design
const inside = (s, x, y) => { const p = outlineWorld(s, 1); let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const grid = new Map(), G = 2000;
shapes.forEach((s, k) => { const b = bboxWorld(s); for (let i = Math.floor(b.x1 / G); i <= Math.floor(b.x2 / G); i++) for (let j = Math.floor(b.y1 / G); j <= Math.floor(b.y2 / G); j++) { const key = i + ',' + j; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k); } });
const coveredByOther = (x, y, self) => (grid.get(Math.floor(x / G) + ',' + Math.floor(y / G)) || []).some((k) => k !== self && inside(shapes[k], x, y));
const edgePts = [], centrePts = [];
shapes.forEach((s, k) => {
  const p = outlineWorld(s, 1), n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 20) continue;
    const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;            // outward normal for a CCW outline
    const ox = mx + 2 * nx, oy = my + 2 * ny, ix = mx - 2 * nx, iy = my - 2 * ny;
    const outward = !inside(s, ox, oy) ? [ox, oy] : [ix, iy];
    if (coveredByOther(outward[0], outward[1], k)) continue;           // a shared (joint) edge, not a resist edge
    edgePts.push([mx, my]);
  }
  const b = bboxWorld(s), c = [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2];
  if (inside(s, c[0], c[1])) centrePts.push(c);
});
console.log(`${shapes.length} design shapes · ${edgePts.length} free edges · ${centrePts.length} centres`);

const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))];
const summarise = (lib, label, extra = {}) => {
  const e = createEngine({ library: lib, psf });
  const ed = [...e.doseAt(edgePts)].map((v) => v / NOM).sort((a, b) => a - b), ce = [...e.doseAt(centrePts)].map((v) => v / NOM).sort((a, b) => a - b);
  const r = { label, edge: { p05: q(ed, 0.05), median: q(ed, 0.5), p95: q(ed, 0.95), within5: ed.filter((v) => Math.abs(v / 0.5 - 1) <= 0.05).length / ed.length }, centre: { p05: q(ce, 0.05), median: q(ce, 0.5), p95: q(ce, 0.95), within5: ce.filter((v) => Math.abs(v - 1) <= 0.05).length / ce.length }, ...extra };
  console.log(`${label.padEnd(34)} edges ${(100 * r.edge.median).toFixed(1)} % [${(100 * r.edge.p05).toFixed(1)}–${(100 * r.edge.p95).toFixed(1)}], ${(100 * r.edge.within5).toFixed(0)} % of edges within ±5 % of 50 · centres ${(100 * r.centre.median).toFixed(1)} % [${(100 * r.centre.p05).toFixed(1)}–${(100 * r.centre.p95).toFixed(1)}]`);
  return r;
};
const runs = process.env.ONLY ? [] : [summarise(design, 'uncorrected')];
for (const [label, opts] of [['Workbench, default', {}], ['Workbench, corner pieces ≤ ¼ edge', { cornerFrac: 0.25 }], ['Workbench, ≤ ¼ edge + natural corners', { cornerFrac: 0.25, corners: 'natural' }]]) {
  const t0 = Date.now();
  const pec = fractureCorrect({ library: design, psf }, opts);
  const s = pec.stats;
  runs.push(summarise(pec.library, label, { seconds: (Date.now() - t0) / 1000, fragments: s.fragments, slivers: s.slivers, converged: s.converged, worstAfterClasses: s.maxErrQuant, doseRange: s.doseRange }));
  console.log(`   ${s.fragments.toLocaleString()} fragments (${s.slivers} slivers absorbed), ${((Date.now() - t0) / 1000).toFixed(1)} s, converged ${s.converged}, worst control point after classes ${(100 * s.maxErrQuant).toFixed(1)} %, doses ${s.doseRange.map((d) => d.toFixed(0)).join('–')}`);
}
const bf = readGds(fs.readFileSync(pecGds), { nominalDose: NOM, doseTable: parseDoseTable(fs.readFileSync(pecTxt, 'utf8')) }).library;
runs.push(summarise(bf, 'Beamfox (its file + dose table)'));
if (outJson) fs.writeFileSync(outJson, JSON.stringify({ edgePoints: edgePts.length, centrePoints: centrePts.length, runs }, null, 1));
