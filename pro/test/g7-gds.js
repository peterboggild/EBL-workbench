// Gate G7 — GDSII read/write (stage 6, DESIGN.md §6.2, §9).
//
// Real files first: CleWin layouts and Beamfox-corrected outputs from the 2024 course
// (test/fixtures/gds). Every boundary in the original must come back as the same polygon (vertex set,
// any start/orientation), write→read→write must be byte-identical, and a Beamfox dose table must
// land on the shapes. Then a synthetic library for what those files do not contain: deep hierarchy,
// a 1000 × 1000 AREF, rotated/mirrored/magnified refs, circles, a fused ring with a hole, and PATHs of
// all four types checked against their exact areas. The CleWin / L-Edit opening test is Peter's.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { check, section, summary, relErr, SRC_ROOT } from './lib.js';
import { readRecords, RecordWriter, RT, real8Encode, real8Decode } from '../src/core/gds/records.js';
import { readGds, parseDoseTable } from '../src/core/gds/read.js';
import { writeGds } from '../src/core/gds/write.js';
import { makeLibrary, makeCell, makeRef, forEachFlatPolygon } from '../src/core/geom/library.js';
import { makeRect, makeCircle, makePoly } from '../src/core/geom/shapes.js';
import { signedArea } from '../src/core/geom/clip.js';

const FIX = path.join(SRC_ROOT, 'test', 'fixtures', 'gds');
const DATE = new Date(2026, 9, 2, 12, 0, 0);
const eqBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// raw boundaries straight from the records (independent of read.js): "L/D" → canonical strings
function rawBoundaries(buf) {
  const out = new Map(); let el = null;
  for (const r of readRecords(buf)) {
    if (r.type === RT.BOUNDARY) el = { L: 0, D: 0, xy: [] };
    else if (el && r.type === RT.LAYER) el.L = r.data[0];
    else if (el && r.type === RT.DATATYPE) el.D = r.data[0];
    else if (el && r.type === RT.XY) el.xy = r.data;
    else if (r.type === RT.ENDEL) {
      if (el) { const k = `${el.L}/${el.D}`; if (!out.has(k)) out.set(k, []); out.get(k).push(canon(el.xy)); }
      el = null;
    }
  }
  for (const v of out.values()) v.sort();
  return out;
}
function canon(xy, scale = 1) {
  let p = [];
  for (let i = 0; i < xy.length; i += 2) p.push([Math.round(xy[i] * scale), Math.round(xy[i + 1] * scale)]);
  p = p.filter((q, i) => i === 0 || q[0] !== p[i - 1][0] || q[1] !== p[i - 1][1]);
  if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
  if (signedArea(p) < 0) p.reverse();
  let k = 0; for (let i = 1; i < p.length; i++) if (p[i][0] < p[k][0] || (p[i][0] === p[k][0] && p[i][1] < p[k][1])) k = i;
  return [...p.slice(k), ...p.slice(0, k)].map((q) => q.join(',')).join(' ');
}
const flatArea = (lib) => { const a = {}; forEachFlatPolygon(lib, lib.top, (layer, pts) => { a[layer] = (a[layer] || 0) + Math.abs(signedArea(pts)); }); return a; };

// ------------------------------------------------------------------
section('real8 (GDS excess-64 floating point)');
{
  const vals = [1e-3, 1e-9, 0.5, 2, 2.5, 90, 45.5, 270, 33.333, -3.75, 1e6, 0.1];
  let worst = 0;
  for (const v of vals) { const b = real8Encode(v); worst = Math.max(worst, relErr(real8Decode(new DataView(b.buffer), 0), v)); }
  check('encode → decode returns every test value', worst < 1e-15, `worst relative error ${worst.toExponential(1)}`);
  const bf = readFileSync(path.join(FIX, '40micron_bf_pec.gds'));
  const units = [...readRecords(bf)].find((r) => r.type === RT.UNITS);
  const raw = bf.subarray(units.offset + 4, units.offset + 20);
  const ours = new Uint8Array([...real8Encode(1e-3), ...real8Encode(1e-9)]);
  check('our UNITS bytes equal Beamfox\'s, byte for byte', eqBytes(raw, ours), [...raw].map((x) => x.toString(16).padStart(2, '0')).join(''));
}

// ------------------------------------------------------------------
section('Real files: CleWin layouts and Beamfox-corrected output');
for (const f of ['opgave.gds', '40micron.gds', 'TheoryAssignmentPattern.gds', 'ClewinTestpattern.gds', '40micron_bf_pec.gds', 'TheoryAssignmentPattern_pec.gds', 'ClewinTestpattern_pec.gds']) {
  const buf = readFileSync(path.join(FIX, f));
  const { library, report } = readGds(buf);
  const orig = rawBoundaries(buf);
  const nOrig = [...orig.values()].reduce((s, v) => s + v.length, 0);
  const nShapes = Object.values(library.cells).reduce((s, c) => s + c.shapes.length, 0);
  const w1 = writeGds(library, { date: DATE });
  const back = rawBoundaries(w1.bytes);
  let same = orig.size === back.size, firstDiff = '';
  for (const [k, v] of orig) {
    const b = back.get(k) || [];
    if (b.length !== v.length || v.some((s, i) => s !== b[i])) { same = false; firstDiff ||= `layer ${k}: ${v.length} vs ${b.length}`; }
  }
  check(`${f}: every boundary comes back as the same polygon (${nOrig} on ${orig.size} layer${orig.size > 1 ? 's' : ''})`, same && nShapes === nOrig, firstDiff || `${nShapes} shapes, ${report.structures} structure(s), ${report.nmPerDbu} nm per DBU`);
  const w2 = writeGds(readGds(w1.bytes).library, { date: DATE });
  check(`${f}: write → read → write is byte-identical`, eqBytes(w1.bytes, w2.bytes), `${w1.bytes.length} vs ${w2.bytes.length} bytes`);
}
{
  const buf = readFileSync(path.join(FIX, 'ClewinTestpattern.gds'));
  const { library } = readGds(buf);
  const shapes = library.cells[library.top].shapes;
  const rects = shapes.filter((s) => s.kind === 'rect').length;
  check('axis-aligned boundaries become editable rectangles', rects > 0, `${rects} rect, ${shapes.length - rects} poly`);
}

section('dose table (corrected GDS + relative doses per layer)');
{
  const table = parseDoseTable(readFileSync(path.join(FIX, '40micron_bf_pec.txt'), 'utf8'));
  check('table parsed', table.size === 9 && table.get(0) === 1 && table.get(8) === 1.8, JSON.stringify([...table]));
  const { library, report } = readGds(readFileSync(path.join(FIX, '40micron_bf_pec.gds')), { doseTable: table, nominalDose: 300 });
  const shapes = library.cells[library.top].shapes;
  const ok = shapes.every((s) => { const L = parseInt(s.layer, 10); return s.dose === 300 && Math.abs(s.writeDose - 300 * table.get(L)) < 1e-9; });
  check('each fragment: target = nominal, writing dose = relative dose of its layer × nominal', ok, `${shapes.length} shapes, warnings: ${report.warnings.length}`);
  check('layers named with their dose', library.layers.some((l) => /dose ×1\.8/.test(l.name)), library.layers.map((l) => l.name).slice(0, 3).join(' · '));
}

// ------------------------------------------------------------------
section('Synthetic library: hierarchy, arrays, transforms, circles, fused ring');
{
  const lib = makeLibrary('SYNTH', 'TOP');
  lib.cells.LEAF = makeCell('LEAF');
  lib.cells.LEAF.shapes.push(makeRect(0, 0, 50, 100, 100), makePoly([[0, 0], [300, 0], [0, 200]], 100, '2/0'));
  let prev = 'LEAF';
  for (let k = 1; k <= 5; k++) {                                   // five levels deep
    const n = `LVL${k}`; lib.cells[n] = makeCell(n);
    lib.cells[n].refs.push(makeRef(prev, { x: 1000 * k, y: -500 * k, rot: k * 30, mag: k === 3 ? 2 : 1, mirrorX: k % 2 === 1 }));
    lib.cells[n].shapes.push(makeCircle(0, 0, 40 + 10 * k, 100));
    prev = n;
  }
  const top = lib.cells.TOP;
  top.refs.push(makeRef('LVL5', { x: 0, y: 0 }));
  top.refs.push(makeRef('LEAF', { x: -50000, y: 0, cols: 1000, rows: 1000, colStep: [400, 0], rowStep: [0, 400] }));
  top.refs.push(makeRef('LEAF', { x: 90000, y: 0, cols: 3, rows: 2, colStep: [500, 100], rowStep: [-80, 600], rot: 90, mirrorX: true }));
  const g = 'g1';                                                     // a fused square ring: 4 bars around a hole
  for (const [cx, cy, hw, hh] of [[0, 9000, 1000, 200], [0, 7000, 1000, 200], [-800, 8000, 200, 1000], [800, 8000, 200, 1000]]) {
    const s = makeRect(cx, cy, hw, hh, 100); s.groupId = g; top.shapes.push(s);
  }
  const dev = makeRect(5000, 5000, 1000, 1000, 0, '200/0'); top.shapes.push(dev);

  const w1 = writeGds(lib, { date: DATE });
  const { library: back, report } = readGds(w1.bytes);
  check('hierarchy kept: same cells, same references', Object.keys(back.cells).length === Object.keys(lib.cells).length && back.top === 'TOP' && back.cells.LVL3.refs[0].cell === 'LVL2', `${Object.keys(back.cells).length} cells, top ${back.top}`);
  const big = back.cells.TOP.refs.find((r) => r.cols === 1000);
  check('1000 × 1000 AREF kept as one array', !!big && big.rows === 1000 && big.colStep[0] === 400 && big.rowStep[1] === 400, big ? `${big.cols} × ${big.rows}, steps ${big.colStep} / ${big.rowStep}` : 'missing');
  const sk = back.cells.TOP.refs.find((r) => r.cols === 3);
  check('skewed, rotated, mirrored AREF kept', !!sk && sk.rot === 90 && sk.mirrorX && sk.colStep[0] === 500 && sk.colStep[1] === 100 && sk.rowStep[0] === -80, sk ? JSON.stringify({ rot: sk.rot, m: sk.mirrorX, c: sk.colStep, r: sk.rowStep }) : 'missing');
  check('rotation, mirror and magnification on SREFs kept', back.cells.LVL3.refs[0].rot === 90 && back.cells.LVL3.refs[0].mag === 2 && back.cells.LVL3.refs[0].mirrorX === true && back.cells.LVL2.refs[0].mirrorX === false, JSON.stringify(back.cells.LVL3.refs[0]));

  // flattened geometry: same vertices, instance by instance. The 10⁶ array is skipped for speed, and
  // the top cell's own shapes too: the fused ring becomes one polygon on export and is checked below.
  const small = (L, ownShapes = true) => ({ ...L, cells: { ...L.cells, TOP: { ...L.cells.TOP, shapes: ownShapes ? L.cells.TOP.shapes : [], refs: L.cells.TOP.refs.filter((r) => r.cols !== 1000) } } });
  const verts = (L) => { const out = []; forEachFlatPolygon(small(L, false), 'TOP', (layer, pts) => out.push(layer + ':' + canon(pts.flat()))); return out.sort(); };
  const polys = (L) => { const out = []; forEachFlatPolygon(small(L, false), 'TOP', (layer, pts) => out.push({ layer, pts })); return out; };
  const pa = polys(lib), pb = polys(back);
  let worst = 0;
  const far = (P, Q) => { let m = 0; for (const [x, y] of P) m = Math.max(m, Math.min(...Q.map(([u, v]) => Math.hypot(x - u, y - v)))); return m; };
  for (let i = 0; i < pa.length && i < pb.length; i++) worst = Math.max(worst, far(pa[i].pts, pb[i].pts), far(pb[i].pts, pa[i].pts));   // both ways
  const sameLayers = pa.length === pb.length && pa.every((q, i) => q.layer === pb[i].layer);
  check('flattened instances, rotated/mirrored/magnified through five levels, land on the same vertices (≤ 1 nm grid rounding × mag 2)', pa.length === 19 && sameLayers && worst <= 2, `${pa.length} polygons, worst vertex offset ${worst.toFixed(2)} nm`);
  const A0 = flatArea(small(lib)), A1 = flatArea(small(back));
  const ringOverlap = 4 * 400 * 200;                                  // each corner: a 400 × 200 overlap of two bars
  check('flattened area per layer unchanged (fused ring counted once)', relErr(A1['1/0'], A0['1/0'] - ringOverlap) < 1e-4 && relErr(A1['2/0'], A0['2/0']) < 1e-12, `1/0: ${A0['1/0'] - ringOverlap} → ${A1['1/0']}, 2/0 equal`);
  const ring = back.cells.TOP.shapes.filter((s) => s.kind === 'poly' && s.layer === '1/0');
  const ringArea = ring.reduce((t, s) => t + signedArea(s.pts), 0);
  check('fused ring exported as one outline with its hole cut in (area = outer − hole)', ring.length === 1 && Math.abs(ringArea - (2000 * 2400 - 1200 * 1600)) < 1e-6 && report.warnings.length === 0, `${ring.length} polygon, area ${ringArea}`);
  check('device areas are not exported by default', !back.cells.TOP.shapes.some((s) => s.layer === '200/0'));
  const w2 = writeGds(back, { date: DATE });
  check('write → read → write byte-identical (synthetic)', eqBytes(w2.bytes, writeGds(readGds(w2.bytes).library, { date: DATE }).bytes), `${w2.bytes.length} bytes`);
}

// ------------------------------------------------------------------
section('PATH → polygon (all four types)');
{
  const rw = new RecordWriter();
  rw.int16(RT.HEADER, [600]); rw.int16(RT.BGNLIB, Array(12).fill(1)); rw.ascii(RT.LIBNAME, 'P'); rw.real8(RT.UNITS, [1e-3, 1e-9]);
  rw.int16(RT.BGNSTR, Array(12).fill(1)); rw.ascii(RT.STRNAME, 'P');
  const path = (type, xy, width, ext) => {
    rw.none(RT.PATH); rw.int16(RT.LAYER, [type + 1]); rw.int16(RT.DATATYPE, [0]);
    rw.int16(RT.PATHTYPE, [type]); rw.int32(RT.WIDTH, [width]);
    if (ext) { rw.int32(RT.BGNEXTN, [ext[0]]); rw.int32(RT.ENDEXTN, [ext[1]]); }
    rw.int32(RT.XY, xy); rw.none(RT.ENDEL);
  };
  path(0, [0, 0, 1000, 0], 100);                 // flush: 1000 × 100
  path(2, [0, 0, 1000, 0], 100);                 // half-width extensions: 1100 × 100
  path(4, [0, 0, 1000, 0], 100, [100, 200]);     // custom: 1300 × 100
  path(1, [0, 0, 1000, 0], 100);                 // round: 1000 × 100 + π·50²
  rw.none(RT.PATH); rw.int16(RT.LAYER, [9]); rw.int16(RT.DATATYPE, [0]); rw.int32(RT.WIDTH, [100]); rw.int32(RT.XY, [0, 0, 1000, 0, 1000, 800]); rw.none(RT.ENDEL);   // L-bend, mitred
  rw.none(RT.ENDSTR); rw.none(RT.ENDLIB);
  const { library } = readGds(rw.bytes(), { tolNm: 0.05 });
  const area = (L) => library.cells.P.shapes.filter((s) => s.layer === `${L}/0`).reduce((t, s) => t + Math.abs(signedArea(s.pts)), 0);
  check('type 0 (flush) = L·W', area(1) === 100000, `${area(1)}`);
  check('type 2 (half-width extension) = (L + W)·W', area(3) === 110000, `${area(3)}`);
  check('type 4 (custom 100 / 200 extension) = (L + 300)·W', area(5) === 130000, `${area(5)}`);
  check('type 1 (round ends) = L·W + π(W/2)² within 0.1 %', relErr(area(2), 100000 + Math.PI * 2500) < 1e-3, `${area(2).toFixed(0)} vs ${(100000 + Math.PI * 2500).toFixed(0)}`);
  check('mitred 90° bend = (L₁ + L₂)·W', Math.abs(area(9) - 180000) < 1e-6, `${area(9)}`);
}

// ------------------------------------------------------------------
section('Dose-class export (fractured writing data)');
{
  const lib = makeLibrary('W', 'TOP');
  const classes = [80, 100, 140, 210];
  [[0, 0], [1, 300], [3, 600], [3, 900]].forEach(([c, x]) => { const s = makeRect(x, 0, 100, 100, 100); s.doseClass = c; lib.cells.TOP.shapes.push(s); });
  const { bytes, doseTable } = writeGds(lib, { mode: 'classes', classes, nominalDose: 100, date: DATE });
  const raw = rawBoundaries(bytes);
  check('each fragment on layer = datatype = its class', raw.get('0/0')?.length === 1 && raw.get('1/1')?.length === 1 && raw.get('3/3')?.length === 2, [...raw.keys()].join(' '));
  const t = parseDoseTable(doseTable);
  check('dose table with the Workbench header, relative to nominal', doseTable.startsWith('# EBL Workbench dose classes') && t.get(3) === 2.1 && t.get(0) === 0.8, doseTable.trim().replace(/\n/g, ' | '));
  const back = readGds(bytes, { doseTable: t, nominalDose: 100 }).library;
  const wd = back.cells.TOP.shapes.map((s) => s.writeDose).sort((a, b) => a - b);
  check('reading it back with its table restores the class doses', JSON.stringify(wd) === JSON.stringify([80, 100, 210, 210]), JSON.stringify(wd));
}

// ------------------------------------------------------------------
section('Self-crossing BOUNDARYs: area counted twice is resolved and named, a keyhole is not');
{
  const cases = {
    // 1 µm frame 0..10 µm drawn as one band whose ends overlap (plus a 1 µm tab below): 100 − 64 + 1 µm²
    ring: { pts: [[0, 0], [10000, 0], [10000, 10000], [0, 10000], [0, -1000], [1000, -1000], [1000, 9000], [9000, 9000], [9000, 1000], [1000, 1000], [1000, 2000], [0, 2000]], area: 37e6, warn: true },
    // lopsided figure eight crossing at (1000, 750): 0.5 + 4.5 µm²
    eight: { pts: [[0, 0], [4000, 3000], [4000, 0], [0, 1000]], area: 5e6, warn: true },
    // a 3 µm square with a 1 µm hole cut in along y = 1 µm (the cut traversed out and back): 9 − 1 µm²
    keyhole: { pts: [[0, 0], [3000, 0], [3000, 3000], [0, 3000], [0, 1000], [1000, 1000], [1000, 2000], [2000, 2000], [2000, 1000], [1000, 1000], [0, 1000]], area: 8e6, warn: false, one: true },
  };
  for (const [name, c] of Object.entries(cases)) {
    const lib = makeLibrary(); lib.cells.TOP.shapes.push(makePoly(c.pts, 100));
    const { library, report } = readGds(writeGds(lib, { date: DATE }).bytes);
    const sh = library.cells.TOP.shapes, A = sh.reduce((t, s) => t + Math.abs(signedArea(s.pts)), 0);
    const warned = report.warnings.some((w) => /crossed or overlapped/.test(w));
    check(`${name}: area enclosed once (${c.area / 1e6} µm²), ${c.warn ? 'with' : 'no'} warning${c.one ? ', kept as one outline' : ''}`, Math.abs(A - c.area) < 1 && warned === c.warn && (!c.one || sh.length === 1), `${sh.length} shapes, ${A} nm², ${JSON.stringify(report.warnings)}`);
  }
}

process.exit(summary('G7 GDS') ? 1 : 0);
