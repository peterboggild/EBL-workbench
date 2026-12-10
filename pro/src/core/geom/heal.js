// Overlaps are never exposed twice (Peter, 2026-11-17).
//
// A writer given two overlapping shapes writes the overlap twice. Data preparation removes overlaps
// before that can happen, and so does the Workbench now: where exposed objects of one cell overlap,
//   the largest dose wins — the object with the lower dose loses the overlapping area;
//   at equal dose the object drawn first keeps it (which one makes no difference to the exposure).
// A small high-dose feature drawn inside a large low-dose area therefore keeps its dose, whatever the
// drawing order.
//
// healOverlaps(lib) returns a library for the exposure, the corrections and the write planning: the same
// object when nothing overlaps, else a copy in which each losing object is replaced by what is left of
// it. The pieces keep the object's key (groupKeyOf: its group id, or its id), its layer, its design dose
// and its writing dose, so a correction computed on the healed library applies to the drawn shapes. The
// design itself (what Pattern Studio shows and edits) is not changed.
//
// Scope: the shapes of each ordinary cell among themselves, across all exposure layers (written together
// they go into the same resist). A library restricted to one layer (lib.onlyLayer: one lithography step
// of several) heals that layer alone: what another step writes does not take area away from this one. Not resolved: overlaps between a cell's shapes and its instances, or between
// instances; packed cells (fractured writing data, which has no overlaps).

import { isExposedPurpose } from './library.js';
import { isPackedCell } from './pack.js';
import { bboxWorld, groupKeyOf } from './shapes.js';
import { booleanObjects, componentShapes, componentsArea, components, objectPaths } from './boolean.js';

export function healOverlaps(lib, stats = null) {
  const off = new Set(lib.layers.filter((l) => !isExposedPurpose(l.purpose)).map((l) => l.key));
  const only = lib.onlyLayers ? new Set(lib.onlyLayers) : null;
  const exposed = lib.onlyLayer ? (k) => k === lib.onlyLayer : only ? (k) => only.has(k) : (k) => !off.has(k);     // one layer (or one exposure) alone: only its own overlaps
  let changed = false; const cells = {};
  for (const [name, cell] of Object.entries(lib.cells)) {
    const shapes = isPackedCell(cell) || !cell.shapes || cell.shapes.length < 2 ? null : healCell(cell.shapes, exposed, stats);
    if (shapes) { cells[name] = { ...cell, shapes }; changed = true; } else cells[name] = cell;
  }
  return changed ? { ...lib, cells } : lib;
}

// → the healed shape list, or null when no exposed objects of the cell overlap
function healCell(shapes, exposed, stats) {
  // objects: a fused group or a single shape, in drawing order
  const byKey = new Map(), objs = [];
  for (const s of shapes) {
    if (!exposed(s.layer)) continue;
    const k = groupKeyOf(s); let o = byKey.get(k);
    if (!o) { o = { key: k, members: [], order: objs.length, dose: s.dose || 0, bb: null, beaters: null }; byKey.set(k, o); objs.push(o); }
    o.members.push(s);
    const b = bboxWorld(s);
    o.bb = o.bb ? { x1: Math.min(o.bb.x1, b.x1), y1: Math.min(o.bb.y1, b.y1), x2: Math.max(o.bb.x2, b.x2), y2: Math.max(o.bb.y2, b.y2) } : { ...b };
  }
  if (objs.length < 2) return null;
  // pairs whose boxes overlap with an area (touching edges do not count): sweep along x
  const sorted = [...objs].sort((a, b) => a.bb.x1 - b.bb.x1);
  let active = [], any = false;
  for (const o of sorted) {
    active = active.filter((a) => a.bb.x2 > o.bb.x1 + 1e-9);
    for (const a of active) {
      if (a.bb.y2 <= o.bb.y1 + 1e-9 || o.bb.y2 <= a.bb.y1 + 1e-9) continue;
      const aWins = a.dose > o.dose || (a.dose === o.dose && a.order < o.order), win = aWins ? a : o, lose = aWins ? o : a;
      (lose.beaters ||= []).push(win); any = true;
    }
    active.push(o);
  }
  if (!any) return null;
  // each loser: what is left of it outside the objects that beat it
  const replace = new Map();   // key → [shapes] (empty: nothing left)
  for (const o of objs) {
    if (!o.beaters) continue;
    const before = componentsArea(components(objectPaths(o.members)));
    const comps = booleanObjects('subtract', [o.members, ...o.beaters.map((b) => b.members)], { base: 0 });
    const after = componentsArea(comps);
    if (before - after <= Math.max(2, 1e-9 * before)) continue;        // the boxes overlapped, the shapes do not
    const src = o.members[0];
    const out = after > 0 ? componentShapes(comps, { layer: src.layer, dose: src.dose }) : [];
    for (const s of out) { s.writeDose = src.writeDose ?? null; if (src.doseClass != null) s.doseClass = src.doseClass; }
    // the pieces keep the object's key: one piece of a single shape keeps its id; otherwise they form one group under the key
    if (out.length === 1 && !src.groupId) { out[0].id = src.id; out[0].groupId = null; } else for (const s of out) s.groupId = o.key;
    replace.set(o.key, out);
    if (stats) {
      stats.objects = (stats.objects || 0) + 1; stats.area = (stats.area || 0) + (before - after);
      // an overlap of two different layers healed as one exposure: worth a word (two lithography steps
      // set to the same exposure lose one layer where they cross)
      const other = [...new Set(o.beaters.map((b) => b.members[0].layer).filter((k) => k !== src.layer))];
      if (other.length) { stats.crossLayer = (stats.crossLayer || 0) + 1; stats.crossPairs ||= []; for (const k of other) { const p = [src.layer, k].sort().join(' + '); if (!stats.crossPairs.includes(p)) stats.crossPairs.push(p); } }
    }
  }
  if (!replace.size) return null;
  const res = [], done = new Set();
  for (const s of shapes) {
    const k = exposed(s.layer) ? groupKeyOf(s) : null, r = k != null ? replace.get(k) : undefined;
    if (r === undefined) { res.push(s); continue; }
    if (!done.has(k)) { done.add(k); res.push(...r); }
  }
  return res;
}
