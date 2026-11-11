// Gate G1G — parametric shapes (N-gons, ellipses, rings, arcs, crosses, rounded rectangles) and the
// boolean operations (merge, subtract, intersect, XOR). Areas against closed forms; pieces of a
// shape with a hole must join without a slit (their union is one outline with one hole).

import { check, section, summary, relErr } from './lib.js';
import { genPolygons, makeGenShapes, applyGenHandle, mirrorGen, normGen, regen, genHandles, flatPhase, describeGen } from '../src/core/geom/primitives.js';
import { outlineWorld, transformShape, makeRect, makeCircle, area } from '../src/core/geom/shapes.js';
import { signedArea } from '../src/core/geom/clip.js';
import { booleanObjects, componentShapes, componentsArea, components, objectPaths, unionOutline } from '../src/core/geom/boolean.js';

const A = (p) => Math.abs(signedArea(p));
const sumA = (polys) => polys.reduce((a, p) => a + A(p), 0);
// the union of a list of shapes, as components
const unionOf = (shapes) => components(objectPaths(shapes));

section('Regular polygons');
{
  for (const n of [3, 4, 5, 6, 8, 12]) {
    const r = 1000, [p] = genPolygons({ type: 'ngon', n, r, phase: flatPhase(n) });
    const exact = 0.5 * n * r * r * Math.sin((2 * Math.PI) / n);
    check(`${n}-gon area = n r² sin(2π/n)/2`, relErr(A(p), exact) < 1e-12 && p.length === n, `${A(p).toFixed(3)} vs ${exact.toFixed(3)}`);
  }
  const [tri] = genPolygons({ type: 'ngon', n: 3, r: 1000, phase: flatPhase(3) });
  const ys = tri.map((q) => q[1]).sort((a, b) => a - b);
  check('triangle with flat phase: a flat bottom (two corners at the same lowest y)', Math.abs(ys[0] - ys[1]) < 1e-9 && ys[2] > 0);
  const [hex] = genPolygons({ type: 'ngon', n: 6, r: 1000, phase: flatPhase(6) });
  const yTop = Math.max(...hex.map((q) => q[1]));
  check('hexagon with flat phase: flat top and bottom (flat-to-flat = √3 r)', relErr(2 * yTop, Math.sqrt(3) * 1000) < 1e-12);
  check('hexagon side = r', relErr(Math.hypot(hex[1][0] - hex[0][0], hex[1][1] - hex[0][1]), 1000) < 1e-12);
  check('description names the hexagon and its side', /hexagon, side 1 µm/.test(describeGen({ type: 'ngon', n: 6, r: 1000, phase: 0 })));
}

section('Ellipse, arc, ring, cross, rounded rectangle');
{
  const [e] = genPolygons({ type: 'ellipse', rx: 3000, ry: 1000 });
  check('ellipse area ≈ π a b (1 nm chord tolerance)', relErr(A(e), Math.PI * 3000 * 1000) < 2e-3, `${(A(e) / (Math.PI * 3e6)).toFixed(5)}`);
  const ring = makeGenShapes({ type: 'ring', ro: 2000, ri: 1200 }, 500, -300, 100, '1/0');
  check('a ring is two half-rings in one fused body', ring.length === 2 && ring[0].groupId && ring[0].groupId === ring[1].groupId && ring[0].groupId.startsWith('gb'));
  const ringA = Math.PI * (2000 ** 2 - 1200 ** 2);
  check('ring area = π (ro² − ri²)', relErr(sumA(ring.map((s) => outlineWorld(s))), ringA) < 2e-3);
  const u = unionOf(ring);
  check('the two halves join without a slit: one outline with one hole', u.length === 1 && u[0].holes.length === 1, `${u.length} outline(s), ${u[0]?.holes.length} hole(s)`);
  check('the hole is the inner circle (area π ri²)', relErr(A(u[0].holes[0]), Math.PI * 1200 ** 2) < 3e-3);
  const [arc] = genPolygons({ type: 'arc', ro: 2000, ri: 1000, a0: 30, a1: 120 });
  check('arc area = span/360 · π (ro² − ri²)', relErr(A(arc), (90 / 360) * Math.PI * (4e6 - 1e6)) < 2e-3);
  const [pie] = genPolygons({ type: 'arc', ro: 1000, ri: 0, a0: 0, a1: 90 });
  check('a pie slice (ri 0) = a quarter disc', relErr(A(pie), Math.PI * 1e6 / 4) < 2e-3);
  const full = genPolygons({ type: 'arc', ro: 1000, ri: 500, a0: 10, a1: 370 });
  check('an arc of a full turn becomes a ring (two pieces)', full.length === 2);
  const [cross] = genPolygons({ type: 'cross', hw: 3000, hh: 2000, aw: 1000 });
  check('cross area = arms − overlap', relErr(A(cross), 6000 * 1000 + 4000 * 1000 - 1000 * 1000) < 1e-12);
  const [rr] = genPolygons({ type: 'rrect', hw: 2000, hh: 1000, cr: 400 });
  check('rounded rectangle area = W·L − (4 − π) r²', relErr(A(rr), 4000 * 2000 - (4 - Math.PI) * 400 * 400) < 2e-3);
  const g = normGen({ type: 'ring', ro: 1000, ri: 5000 });
  check('normGen keeps the inner radius inside the outer', g.ri < g.ro);
}

section('Handles, mirroring, scaling');
{
  const [s] = makeGenShapes({ type: 'ellipse', rx: 1000, ry: 500 }, 0, 0, 100);
  applyGenHandle(s, 0, [2500, 30]);
  check('the right handle of an ellipse sets its x radius', s.gen.rx === 2500 && s.gen.ry === 500);
  check('the outline follows the parameters', relErr(Math.max(...s.pts.map((p) => p[0])), 2500) < 1e-12);
  const [a] = makeGenShapes({ type: 'arc', ro: 2000, ri: 1000, a0: 20, a1: 80 }, 0, 0, 100);
  check('an arc has 4 handles (start, end, outer, inner)', genHandles(a.gen).length === 4);
  applyGenHandle(a, 1, [0, 3000]);
  check('dragging the end handle sets the end angle', Math.abs(a.gen.a1 - 90) < 1e-9 && a.gen.ro === 2000);
  // mirroring: the regenerated outline of the mirrored parameters is the mirrored outline
  for (const gen of [{ type: 'arc', ro: 2000, ri: 800, a0: 15, a1: 140 }, { type: 'ngon', n: 5, r: 1000, phase: 13 }]) {
    for (const ax of ['h', 'v']) {
      const [p] = genPolygons(gen), [q] = genPolygons(mirrorGen(gen, ax));
      const m = p.map(([x, y]) => (ax === 'h' ? [-x, y] : [x, -y]));
      const near = m.every(([x, y]) => q.some(([u, v]) => Math.hypot(u - x, v - y) < 1e-6));
      check(`mirror (${ax}) of a ${gen.type} = the outline of its mirrored parameters`, near && Math.abs(A(p) - A(q)) < 1e-6);
    }
  }
  const [h] = makeGenShapes({ type: 'ngon', n: 6, r: 1000, phase: 0 }, 100, 200, 100);
  const t = transformShape(h, { x: 0, y: 0, mag: 2, mirrorX: true });
  const before = t.pts.map((p) => p.slice());
  regen(t);
  check('a magnified/mirrored instance keeps parameters that regenerate the same outline', t.gen.r === 2000 && t.pts.every(([x, y]) => before.some(([u, v]) => Math.hypot(u - x, v - y) < 1e-6)));
}

section('Booleans');
{
  const sq = (cx, cy, w) => makeRect(cx, cy, w / 2, w / 2, 100);
  const a = sq(0, 0, 2000), b = sq(1000, 1000, 2000);           // overlap 1000 × 1000
  const ar = (op, objs, o) => componentsArea(booleanObjects(op, objs, o));
  check('merge: 4 + 4 − 1 µm²', relErr(ar('merge', [[a], [b]]), 7e6) < 1e-9);
  check('intersect: 1 µm²', relErr(ar('intersect', [[a], [b]]), 1e6) < 1e-9);
  check('subtract (base = first): 4 − 1 µm²', relErr(ar('subtract', [[a], [b]], { base: 0 }), 3e6) < 1e-9);
  check('xor: 7 − 1 µm²', relErr(ar('xor', [[a], [b]]), 6e6) < 1e-9);
  const c = sq(-1000, 1000, 2000);
  check('xor of three: area covered an odd number of times', relErr(ar('xor', [[a], [b], [c]]), 4e6 * 3 - 4 * 1e6 + 0) < 1e-9, `${ar('xor', [[a], [b], [c]]) / 1e6}`);
  // a hole: a small square cut out of a big one
  const big = sq(0, 0, 10000), small = sq(1000, 500, 2000);
  const comps = booleanObjects('subtract', [[big], [small]], { base: 0 });
  check('subtract inside: one outline with one hole', comps.length === 1 && comps[0].holes.length === 1);
  const sh = componentShapes(comps, { layer: '1/0', dose: 120 });
  check('…stored as a fused body of hole-free pieces', sh.length >= 2 && sh.every((s) => s.groupId && s.groupId === sh[0].groupId && s.groupId.startsWith('gb')));
  check('…with the dose and layer given', sh.every((s) => s.dose === 120 && s.layer === '1/0'));
  check('…whose area is 100 − 4 µm²', relErr(sumA(sh.map((s) => outlineWorld(s))), 96e6) < 1e-9);
  const back = unionOf(sh);
  check('…and whose pieces join without a slit (one outline, one hole)', back.length === 1 && back[0].holes.length === 1);
  check('pieces sit on the 1 nm grid (whole-nm corners and centres)', sh.every((s) => Number.isInteger(s.cx) && s.pts.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y))));
  // disjoint pieces stay separate objects
  const far = sq(50000, 0, 1000);
  const m2 = booleanObjects('merge', [[a], [far]]);
  check('merging objects that do not touch gives separate outlines', m2.length === 2);
  check('intersect of objects that do not touch is empty', booleanObjects('intersect', [[a], [far]]).length === 0);
  // a fused group counts as one object
  const g1 = sq(0, 0, 2000), g2 = sq(1500, 0, 2000); g1.groupId = g2.groupId = 'g1';
  check('a fused group is one object (its union)', relErr(componentsArea(booleanObjects('subtract', [[g1, g2], [sq(0, 0, 500)]], { base: 0 })), (3500 * 2000) - 500 * 500) < 1e-9);
  // circles: the boolean works on their polygon outlines
  const ci = makeCircle(0, 0, 1000, 100), ring = booleanObjects('subtract', [[ci], [makeCircle(0, 0, 500, 100)]], { base: 0 });
  check('circle minus a smaller concentric circle = a ring', ring.length === 1 && ring[0].holes.length === 1 && relErr(componentsArea(ring), Math.PI * (1e6 - 0.25e6)) < 3e-3);
  const uo = unionOutline([g1, g2]);
  check('unionOutline of a fused group is one outline', uo.length === 1 && relErr(A(uo[0]), 3500 * 2000) < 1e-9);
  check('area() of a generated polygon matches its outline', relErr(area(makeGenShapes({ type: 'ngon', n: 6, r: 1000, phase: 0 }, 0, 0, 1)[0]), 1.5 * Math.sqrt(3) * 1e6) < 1e-12);
}

section('GDS round trip');
{
  const { makeLibrary } = await import('../src/core/geom/library.js');
  const { writeGds } = await import('../src/core/gds/write.js');
  const { readGds } = await import('../src/core/gds/read.js');
  const lib = makeLibrary();
  const ring = makeGenShapes({ type: 'ring', ro: 3000, ri: 2000 }, 0, 0, 100, '1/0');
  const hex = makeGenShapes({ type: 'ngon', n: 6, r: 1000, phase: 0 }, 10000, 0, 100, '1/0');
  const holed = componentShapes(booleanObjects('subtract', [[makeRect(20000, 0, 3000, 3000, 100)], [makeRect(20000, 0, 1000, 1000, 100)]], { base: 0 }), { layer: '1/0', dose: 100 });
  lib.cells.TOP.shapes.push(...ring, ...hex, ...holed);
  const { bytes, report } = writeGds(lib, { date: new Date(Date.UTC(2026, 0, 1)) });
  check('a ring and a holed square are written as one outline each (merged, hole cut)', report.fusedMerged === 2, JSON.stringify({ merged: report.fusedMerged, holes: report.holesCut }));
  const back = readGds(bytes).library, sh = back.cells[back.top].shapes;
  const total = sh.reduce((a, s) => a + A(outlineWorld(s)), 0);
  const want = Math.PI * (9e6 - 4e6) + 1.5 * Math.sqrt(3) * 1e6 + 36e6 - 4e6;
  check('read back: the total area survives (ring, hexagon, square with a hole)', relErr(total, want) < 3e-3, `${(total / 1e6).toFixed(3)} vs ${(want / 1e6).toFixed(3)} µm²`);
}

process.exitCode = summary('G1G') ? 1 : 0;
