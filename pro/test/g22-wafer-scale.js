// Gate G22 (2026-12-10) — wafer-scale proximity correction (Peter: "it still is a problem that the program
// cannot fragment … this device, even the Pro version"):
//   1 the guard: a region whose long-range grid would need cells coarser than β/4 keeps the backscatter in the
//     long range (before: re-split into the "short range" at 56 µm cells, and a long-range correction of the
//     SQUID wafer returned every fragment at its base dose);
//   2 islands: the long range on such a region is computed per island of points, each on its own fine grid,
//     and agrees with each island computed alone;
//   3 context classes: array elements further apart than the long range's reach are one class, and isolated
//     arrays alike share their classes (the SQUID wafer: 60 classes → 1, 5.1 M fragments → 85 k);
//   + a one-row array (rowStep [0, 0]) sees touching shapes as joints (they were missed: singular lattice).
import fs from 'node:fs';
import path from 'node:path';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { makeLibrary, makeCell } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { defaultPsfSettings, projectFromJSON } from '../src/core/project.js';

const um = (v) => v * 1000, mm = (v) => v * 1e6;
const PSF = { ...defaultPsfSettings(), mode: 'manual', alpha: 8.05, beta: 31200, eta: 0.7 };
const ref = (cell, x, y, cols = 1, rows = 1, colStep = [0, 0], rowStep = [0, 0]) => ({ id: `i${x}_${y}_${cell}`, cell, x, y, rot: 0, mag: 1, mirrorX: false, cols, rows, colStep, rowStep });
// a device: a 20 × 30 µm pad and a 0.5 µm line touching it (a joint), 200 µm long
function deviceCell(name = 'DEV') {
  const c = makeCell(name);
  c.shapes.push(makeRect(-um(12.5), 0, um(10), um(15), 300, '1/0'), makeRect(-um(2.25), 0, um(0.25), um(100), 300, '1/0'));
  return c;
}
const project = (lib) => ({ library: lib, psf: PSF });
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

section('1–2 The guard and the islands (engine)');
{
  // two devices 40 mm apart: one grid would need 22 µm cells (> β/4 = 7.8 µm)
  const lib = makeLibrary('ISL'), top = lib.cells[lib.top];
  lib.cells.DEV = deviceCell();
  top.refs.push(ref('DEV', 0, 0), ref('DEV', mm(40), 0));
  const e = createEngine(project(lib));
  const P = e.prepare({ x1: -um(30), y1: -um(110), x2: mm(40) + um(30), y2: um(110) });
  const beta = 31200;
  check('a 40 mm region: prepare says parts and keeps β in the long range', !!P.parts && P.split.lr.terms.some((t) => Math.abs(t.s - beta) / beta < 0.01) && P.grid.dx === e.hTarget, `parts ${!!P.parts}, lr terms ${P.split.lr.terms.map((t) => (t.s / 1000).toFixed(1) + ' µm').join(', ')}, cell ${P.grid.dx.toFixed(0)} nm`);
  const small = e.prepare({ x1: -um(30), y1: -um(110), x2: um(30), y2: um(110) });
  check('a small region: one grid as before (no parts)', !small.parts && small.grid.nx > 0);
  // the long range at points on both devices: together (islands) vs each alone
  const pts = [[-um(12.5), 0], [-um(2.25), um(50)], [mm(40) - um(12.5), 0], [mm(40) - um(2.25), um(50)]];
  const both = e.doseAt(pts, 'longrange');
  const a = e.doseAt(pts.slice(0, 2), 'longrange'), b = e.doseAt(pts.slice(2), 'longrange');
  const worst = Math.max(...[a[0], a[1], b[0], b[1]].map((v, k) => rel(both[k], v)));
  check('islands: the long range at both devices equals each computed alone', worst < 1e-9 && both[0] > 10, `worst ${worst.toExponential(1)}, LR at the pad ${both[0].toFixed(1)} µC/cm²`);
  const d2 = e.doseAt(pts, 'delivered'), d1 = e.doseAt(pts.slice(0, 2), 'delivered');
  check('delivered dose too (short range + islands)', rel(d2[0], d1[0]) < 1e-9 && rel(d2[1], d1[1]) < 1e-9, `${d2[0].toFixed(2)} vs ${d1[0].toFixed(2)}`);
  // the operator form the correction uses
  const op = e.lrOperator(pts, () => 0);
  const got = op.apply(Float64Array.from([300]));
  check('lrOperator on islands: two parts, the same long range (unit key at the design dose)', op.parts === 2 && Math.max(...got.map((v, k) => rel(v, both[k]))) < 1e-6, `parts ${op.parts}, ${got[0].toFixed(2)} vs ${both[0].toFixed(2)}`);
}

section('3 Context classes: isolated arrays share, dense arrays as before');
{
  // a mini wafer: 2 rows × 3 chips 10 mm apart, each chip one device; the device alone for reference
  const mk = (rows) => { const lib = makeLibrary('W', 'WAFER'); lib.cells.DEV = deviceCell(); rows.forEach((y, j) => lib.cells.WAFER.refs.push(ref('DEV', 0, y, 3, 1, [mm(10), 0], [0, 0]))); return lib; };
  const one = makeLibrary('ONE'); one.cells.DEV = deviceCell(); one.cells[one.top].refs.push(ref('DEV', 0, 0));
  const rOne = fractureCorrect(project(one), { range: 'long' });
  const rW = fractureCorrect(project(mk([0, mm(10)])), { range: 'long' });
  const rN = fractureCorrect(project(mk([0, mm(10)])), { range: 'long', shareClasses: false });
  check('6 chips in two one-row arrays: one class, solved once', rW.stats.arrayClasses === 1 && rW.stats.classPlacements === 2 && rW.stats.fragments === rOne.stats.fragments, `classes ${rW.stats.arrayClasses}, placements ${rW.stats.classPlacements}, fragments ${rW.stats.fragments} (one device: ${rOne.stats.fragments})`);
  check('… with the doses of the device corrected alone', rel(rW.stats.doseRange[0], rOne.stats.doseRange[0]) < 0.005 && rel(rW.stats.doseRange[1], rOne.stats.doseRange[1]) < 0.005, `${rW.stats.doseRange.map((v) => v.toFixed(1)).join('–')} vs ${rOne.stats.doseRange.map((v) => v.toFixed(1)).join('–')}`);
  check('without sharing (islands carry the long range): 6 classes, 6 islands, the same doses', rN.stats.arrayClasses === 6 && rN.stats.lrIslands === 6 && rel(rN.stats.doseRange[1], rOne.stats.doseRange[1]) < 0.005 && rN.stats.iterations > 1, `classes ${rN.stats.arrayClasses}, islands ${rN.stats.lrIslands}, ${rN.stats.doseRange.map((v) => v.toFixed(1)).join('–')}, ${rN.stats.iterations} iterations`);
  check('joints are found in one-row arrays (rowStep 0): the pad meets the line', (rW.stats.kinds.joint ?? 0) > 0 && rW.stats.kinds.joint === rOne.stats.kinds.joint, `${rW.stats.kinds.joint} vs ${rOne.stats.kinds.joint} alone`);
  // a dense array (elements within reach of each other): sharing changes nothing
  const dense = makeLibrary('D'); const dot = makeCell('DOT'); dot.shapes.push(makeRect(0, 0, 250, 250, 300, '1/0')); dense.cells.DOT = dot;
  dense.cells[dense.top].refs.push(ref('DOT', 0, 0, 40, 40, [1000, 0], [0, 1000]));
  const d1 = fractureCorrect(project(dense), { range: 'long' }), d0 = fractureCorrect(project(dense), { range: 'long', shareClasses: false });
  // two gratings 120 µm apart (one array, rows beyond the reach) among different pads: not isolated, so its
  // rows keep their own classes (the first version merged them: G5H off by 3.9 %)
  const mixed = makeLibrary('M'); const gr = makeCell('GR'); for (let k = 0; k < 8; k++) gr.shapes.push(makeRect(k * 300, 0, 60, um(4), 300, '1/0')); mixed.cells.GR = gr;
  mixed.cells[mixed.top].refs.push(ref('GR', 0, 0, 1, 2, [0, 0], [0, um(120)]));
  mixed.cells[mixed.top].shapes.push(makeRect(-um(40), 0, um(20), um(20), 300, '1/0'), makeRect(um(40), um(120), um(5), um(5), 300, '1/0'));
  const m1 = fractureCorrect(project(mixed), { range: 'long' }), m0 = fractureCorrect(project(mixed), { range: 'long', shareClasses: false });
  check('rows beyond the reach but among different neighbours: classes kept apart', m1.stats.arrayClasses === m0.stats.arrayClasses && m1.stats.arrayClasses === 2 && rel(m1.stats.doseRange[1], m0.stats.doseRange[1]) < 1e-12, `${m1.stats.arrayClasses} classes (unshared ${m0.stats.arrayClasses})`);
  check('a dense 40 × 40 array at 1 µm: the same classes and doses as before', d1.stats.arrayClasses === d0.stats.arrayClasses && d1.stats.fragments === d0.stats.fragments && rel(d1.stats.doseRange[1], d0.stats.doseRange[1]) < 1e-12, `${d1.stats.arrayClasses} classes both ways`);
}

section('The SQUID wafer');
{
  const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
  const p = projectFromJSON(fs.readFileSync(file, 'utf8'));
  const chip = projectFromJSON(fs.readFileSync(file, 'utf8')); chip.library.top = 'CHIP';
  let t = Date.now(); const rc = fractureCorrect(chip, { range: 'long' }); const tc = Date.now() - t;
  t = Date.now(); const rw = fractureCorrect(p, { range: 'long' }); const tw = Date.now() - t;
  // the SQUID's two junction layers are two exposures (2026-12-10): one class per exposure
  const nExp = rw.stats.exposures ? rw.stats.exposures.length : 1;
  check('the whole wafer (60 chips × 45 SQUIDs): one class per exposure, as many fragments as one chip', rw.stats.arrayClasses === nExp && Math.abs(rw.stats.fragments - rc.stats.fragments) < 0.01 * rc.stats.fragments, `${rw.stats.fragments.toLocaleString()} fragments (chip: ${rc.stats.fragments.toLocaleString()}; before: 5.1 M), ${(tw / 1000).toFixed(1)} s (chip ${(tc / 1000).toFixed(1)} s)`);
  // 1 %: the wafer is one context class per exposure, the chip 45, so their interior tiles lie on different
  // grids and the lowest dose (an interior tile's) differs by up to ~0.5 %; edges, joints, corners and ends are
  // the same fragments. (Corrected as one exposure the crossing set the minimum and hid this; 0.3 % then.)
  check('… corrected, with the chip\'s doses (before: every fragment at the base dose 300)', rw.stats.iterations > 1 && rel(rw.stats.doseRange[0], rc.stats.doseRange[0]) < 0.01 && rel(rw.stats.doseRange[1], rc.stats.doseRange[1]) < 0.003, `${rw.stats.doseRange.map((v) => v.toFixed(1)).join('–')} µC/cm² (chip ${rc.stats.doseRange.map((v) => v.toFixed(1)).join('–')})`);
  check('… and the same joints as the chip (patch on wire, arm over wire)', rw.stats.kinds.joint === rc.stats.kinds.joint && rw.stats.kinds.joint > 10000, `${rw.stats.kinds.joint} vs ${rc.stats.kinds.joint}`);
}
process.exitCode = summary('G22 wafer-scale correction: guard, islands, context classes') ? 1 : 0;
