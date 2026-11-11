// EBL Writing Time & Pattern Estimator v2: gds_core.js + ebl_core.js, extracted from EBL_Estimator_v2_SourceCode.md
// (JEOL analysis module, built 2026-10-05). The JEOL gate checks the Workbench module against it.

/* =====================================================================
   GDSII reader with full hierarchy (SREF/AREF + STRANS) — v2
   Pure functions, no DOM. Coordinates stay in database units (db)
   until the caller converts with lib.dbUnitM.
   ===================================================================== */
const GR = { LIBNAME: 0x02, UNITS: 0x03, BGNSTR: 0x05, STRNAME: 0x06, ENDSTR: 0x07,
  BOUNDARY: 0x08, PATH: 0x09, SREF: 0x0A, AREF: 0x0B, TEXT: 0x0C, LAYER: 0x0D, DATATYPE: 0x0E, WIDTH: 0x0F, XY: 0x10, ENDEL: 0x11,
  SNAME: 0x12, COLROW: 0x13, NODE: 0x15, STRANS: 0x1A, MAG: 0x1B, ANGLE: 0x1C, PATHTYPE: 0x21, BOX: 0x2D, BOXTYPE: 0x2E,
  BGNEXTN: 0x30, ENDEXTN: 0x31 };

function gU16(b, o) { return (b[o] << 8) | b[o + 1]; }
function gI16(b, o) { const v = gU16(b, o); return v >= 0x8000 ? v - 0x10000 : v; }
function gI32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
function gReal8(b, o) {
  const b0 = b[o], sign = (b0 & 0x80) ? -1 : 1, exp = (b0 & 0x7f) - 64;
  let m = 0; for (let i = 1; i < 8; i++) m = m * 256 + b[o + i];
  return sign * m * Math.pow(2, -56) * Math.pow(16, exp);
}
function gStr(b, s, e) { let r = ''; for (let i = s; i < e; i++) { if (b[i] === 0) break; r += String.fromCharCode(b[i]); } return r; }

function polyAreaSigned(xy) {
  let a = 0; const n = xy.length >> 1; if (n < 3) return 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += xy[2 * i] * xy[2 * j + 1] - xy[2 * j] * xy[2 * i + 1]; }
  return a / 2;
}
function xyBbox(xy) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i + 1 < xy.length; i += 2) { const x = xy[i], y = xy[i + 1]; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
  return [x1, y1, x2, y2];
}
function bbUnion(a, b) { if (!a) return b ? b.slice() : null; if (!b) return a.slice(); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }

/** PATH area = (centre-line length + end extensions) × width. Corner overlaps/gaps ignored (< 1 % for typical paths). */
function pathArea(xy, width, pathtype, bgn, end) {
  const w = Math.abs(width); if (!(w > 0) || !xy || xy.length < 4) return 0;
  let len = 0;
  for (let i = 0; i + 3 < xy.length; i += 2) len += Math.hypot(xy[i + 2] - xy[i], xy[i + 3] - xy[i + 1]);
  let ext = 0;
  if (pathtype === 2) ext = w;                       // half-width square extension at both ends
  else if (pathtype === 1) ext = w * Math.PI / 4;    // round ends: two half discs
  else if (pathtype === 4) ext = (bgn || 0) + (end || 0);
  return (len + ext) * w;
}
/** PATH → per-segment quads (for drawing). */
function pathPolys(xy, width, pathtype, bgn, end) {
  const w = Math.abs(width) / 2, out = []; if (!(w > 0) || !xy || xy.length < 4) return out;
  const n = xy.length >> 1;
  for (let i = 0; i < n - 1; i++) {
    let x1 = xy[2 * i], y1 = xy[2 * i + 1], x2 = xy[2 * i + 2], y2 = xy[2 * i + 3];
    const L = Math.hypot(x2 - x1, y2 - y1); if (L === 0) continue;
    const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    let eb = 0, ee = 0;
    if (pathtype === 2) { eb = i === 0 ? w : 0; ee = i === n - 2 ? w : 0; }
    else if (pathtype === 4) { eb = i === 0 ? (bgn || 0) : 0; ee = i === n - 2 ? (end || 0) : 0; }
    x1 -= ux * eb; y1 -= uy * eb; x2 += ux * ee; y2 += uy * ee;
    const nx = -uy * w, ny = ux * w;
    out.push([x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny]);
  }
  return out;
}

/** Parse the whole library into structures (no flattening). */
function parseGdsLibrary(bytes) {
  const structs = new Map(); const order = [];
  let userUnit = null, dbUnitM = null, libName = '';
  let cur = null, el = null;
  const n = bytes.length; let pos = 0;
  while (pos + 4 <= n) {
    const len = gU16(bytes, pos); if (len < 4) break;
    const rt = bytes[pos + 2], s = pos + 4, e = Math.min(pos + len, n);
    switch (rt) {
      case GR.LIBNAME: libName = gStr(bytes, s, e); break;
      case GR.UNITS: userUnit = gReal8(bytes, s); dbUnitM = gReal8(bytes, s + 8); break;
      case GR.BGNSTR: cur = { name: '', els: [], refs: [] }; break;
      case GR.STRNAME: if (cur) { cur.name = gStr(bytes, s, e); structs.set(cur.name, cur); order.push(cur.name); } break;
      case GR.ENDSTR: cur = null; break;
      case GR.BOUNDARY: el = { k: 'B', layer: 0, dt: 0 }; break;
      case GR.BOX: el = { k: 'X', layer: 0, dt: 0 }; break;
      case GR.PATH: el = { k: 'P', layer: 0, dt: 0, width: 0, pathtype: 0 }; break;
      case GR.SREF: el = { k: 'S', sname: '', mag: 1, angle: 0, reflect: false }; break;
      case GR.AREF: el = { k: 'A', sname: '', mag: 1, angle: 0, reflect: false, cols: 1, rows: 1 }; break;
      case GR.TEXT: case GR.NODE: el = { k: 'T' }; break;
      case GR.LAYER: if (el) el.layer = gI16(bytes, s); break;
      case GR.DATATYPE: case GR.BOXTYPE: if (el) el.dt = gI16(bytes, s); break;
      case GR.WIDTH: if (el) el.width = gI32(bytes, s); break;
      case GR.PATHTYPE: if (el) el.pathtype = gI16(bytes, s); break;
      case GR.BGNEXTN: if (el) el.bgn = gI32(bytes, s); break;
      case GR.ENDEXTN: if (el) el.end = gI32(bytes, s); break;
      case GR.SNAME: if (el) el.sname = gStr(bytes, s, e); break;
      case GR.COLROW: if (el) { el.cols = gI16(bytes, s); el.rows = gI16(bytes, s + 2); } break;
      case GR.STRANS: if (el) { el.reflect = (bytes[s] & 0x80) !== 0; } break;
      case GR.MAG: if (el) el.mag = gReal8(bytes, s); break;
      case GR.ANGLE: if (el) el.angle = gReal8(bytes, s); break;
      case GR.XY: if (el) { const c = (e - s) >> 2; const a = new Float64Array(c); for (let i = 0; i < c; i++) a[i] = gI32(bytes, s + 4 * i); el.xy = a; } break;
      case GR.ENDEL:
        if (el && cur) {
          if (el.k === 'S' || el.k === 'A') cur.refs.push(el);
          else if (el.k !== 'T' && el.xy) {
            if ((el.k === 'B' || el.k === 'X') && el.xy.length >= 4) {
              const m = el.xy.length; if (el.xy[0] === el.xy[m - 2] && el.xy[1] === el.xy[m - 1]) el.xy = el.xy.slice(0, m - 2);
            }
            cur.els.push(el);
          }
        }
        el = null; break;
      default: break;
    }
    pos += len;
  }
  const warnings = [];
  if (dbUnitM == null) { dbUnitM = 1e-9; warnings.push('No UNITS record — assuming 1 nm database unit.'); }
  const referenced = new Set();
  for (const st of structs.values()) for (const r of st.refs) referenced.add(r.sname);
  const tops = order.filter(nm => !referenced.has(nm));
  const missing = [...referenced].filter(nm => !structs.has(nm));
  if (missing.length) warnings.push(`Referenced cell(s) not defined in file: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}`);
  return { libName, userUnit, dbUnitM, structs, order, tops, warnings, spaSubfieldDb: 4.095e-6 / dbUnitM }; // JBX-9500FS floating subfield 4.095 µm
}

/* ---- affine transforms [a,b,c,d,tx,ty]:  x' = a·x + c·y + tx ;  y' = b·x + d·y + ty ---- */
function tMul(p, q) { // apply q first, then p
  return [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
          p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
}
function refTransform(r, ox, oy) {
  const m = r.mag || 1, th = (r.angle || 0) * Math.PI / 180;
  let cs = Math.cos(th), sn = Math.sin(th);
  if (Math.abs(cs) < 1e-12) cs = 0; if (Math.abs(sn) < 1e-12) sn = 0;
  const f = r.reflect ? -1 : 1; // GDS: reflect about x-axis first, then magnify, rotate, translate
  return [m * cs, m * sn, -m * sn * f, m * cs * f, ox, oy];
}
function tPt(t, x, y) { return [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]]; }
function tBbox(t, bb) {
  if (!bb) return null;
  const p = [tPt(t, bb[0], bb[1]), tPt(t, bb[2], bb[1]), tPt(t, bb[0], bb[3]), tPt(t, bb[2], bb[3])];
  return [Math.min(p[0][0], p[1][0], p[2][0], p[3][0]), Math.min(p[0][1], p[1][1], p[2][1], p[3][1]),
          Math.max(p[0][0], p[1][0], p[2][0], p[3][0]), Math.max(p[0][1], p[1][1], p[2][1], p[3][1])];
}
/** Instance transforms for one SREF/AREF. */
function refPlacements(r) {
  const xy = r.xy; if (!xy || xy.length < 2) return [];
  if (r.k === 'S') return [refTransform(r, xy[0], xy[1])];
  const cols = Math.max(1, r.cols), rows = Math.max(1, r.rows);
  const ox = xy[0], oy = xy[1];
  const cx = (xy[2] - ox) / cols, cy = (xy[3] - oy) / cols; // column step vector
  const rx = (xy[4] - ox) / rows, ry = (xy[5] - oy) / rows; // row step vector
  const out = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push(refTransform(r, ox + i * cx + j * rx, oy + i * cy + j * ry));
  return out;
}
function refCount(r) { return r.k === 'A' ? Math.max(1, r.cols) * Math.max(1, r.rows) : 1; }

/**
 * Hierarchical statistics per "layer/datatype" for a cell (memoised).
 * Returns Map key → { area (db²), count (shapes), bbox (db) }.
 * Child area scales by mag². Overlapping shapes are summed (not unioned).
 */
function cellStats(lib, name, memo, stack = new Set()) {
  if (!memo) memo = lib._statsMemo || (lib._statsMemo = new Map());
  if (memo.has(name)) return memo.get(name);
  const st = lib.structs.get(name);
  const out = new Map();
  if (!st) { memo.set(name, out); return out; }
  if (stack.has(name)) throw new Error(`Recursive GDS reference at cell '${name}'`);
  stack.add(name);
  const add = (key, area, count, bb) => {
    let e = out.get(key);
    if (!e) { e = { area: 0, count: 0, bbox: [Infinity, Infinity, -Infinity, -Infinity] }; out.set(key, e); }
    e.area += area; e.count += count;
    const b = e.bbox; if (bb[0] < b[0]) b[0] = bb[0]; if (bb[1] < b[1]) b[1] = bb[1]; if (bb[2] > b[2]) b[2] = bb[2]; if (bb[3] > b[3]) b[3] = bb[3];
  };
  const tmp = [0, 0, 0, 0];
  for (const el of st.els) {
    const key = el.key || (el.key = `${el.layer}/${el.dt}`);
    const xy = el.xy, n = xy.length;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, ar = 0, per = 0;
    for (let p = 0; p < n; p += 2) {
      const x = xy[p], y = xy[p + 1];
      if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      const q = p + 2 < n ? p + 2 : 0; ar += x * xy[q + 1] - xy[q] * y; per += Math.hypot(xy[q] - x, xy[q + 1] - y);
    }
    const rectLike = el.k === 'X' || (n === 8 && Math.abs(Math.abs(ar) / 2 - (x2 - x1) * (y2 - y1)) < 1e-6 * (x2 - x1) * (y2 - y1));
    if (el.k === 'P') {
      const w = Math.abs(el.width) / 2 + Math.max(el.bgn || 0, el.end || 0, 0);
      tmp[0] = x1 - w; tmp[1] = y1 - w; tmp[2] = x2 + w; tmp[3] = y2 + w;
      add(key, pathArea(xy, el.width, el.pathtype, el.bgn, el.end), 1, tmp);
    } else { tmp[0] = x1; tmp[1] = y1; tmp[2] = x2; tmp[3] = y2; add(key, Math.abs(ar) / 2, 1, tmp); }
    // expected number of subfield pieces (JEOL "SPA" figures) for a shape of this size
    if (lib.spaSubfieldDb) {
      const e = out.get(key), sf = lib.spaSubfieldDb;
      e.spa = (e.spa || 0) + (rectLike || el.k === 'P' && n === 4
        ? Math.max(1, Math.ceil((tmp[2] - tmp[0]) / sf - 1e-9)) * Math.max(1, Math.ceil((tmp[3] - tmp[1]) / sf - 1e-9))
        : Math.max(1, Math.abs(ar) / 2 / (sf * sf) + per / sf)); // non-rectangular: subfields covered ≈ area/sf² + perimeter/sf
    }
  }
  for (const r of st.refs) {
    const child = cellStats(lib, r.sname, memo, stack);
    if (!child.size) continue;
    const pls = refPlacements(r); const m2 = (r.mag || 1) ** 2;
    let corner = pls;
    if (r.k === 'A' && pls.length > 4) {
      const cols = Math.max(1, r.cols), rows = Math.max(1, r.rows);
      corner = [pls[0], pls[cols - 1], pls[(rows - 1) * cols], pls[rows * cols - 1]];
    }
    for (const [key, e] of child) {
      let bb = null; for (const t of corner) bb = bbUnion(bb, tBbox(t, e.bbox));
      add(key, e.area * m2 * pls.length, e.count * pls.length, bb);
      if (e.spa) { const o = out.get(key); o.spa = (o.spa || 0) + e.spa * pls.length; }
    }
  }
  stack.delete(name);
  memo.set(name, out);
  return out;
}

/** Number of placements of each descendant cell under `name` (for the hierarchy summary). */
function cellUsage(lib, name) {
  const counts = new Map();
  const memo = new Map();
  const sub = nm => { // returns Map child → count under one instance of nm
    if (memo.has(nm)) return memo.get(nm);
    const st = lib.structs.get(nm); const m = new Map();
    if (st) for (const r of st.refs) {
      const k = refCount(r);
      m.set(r.sname, (m.get(r.sname) || 0) + k);
      for (const [c, n] of sub(r.sname)) m.set(c, (m.get(c) || 0) + n * k);
    }
    memo.set(nm, m); return m;
  };
  for (const [c, n] of sub(name)) counts.set(c, n);
  return counts;
}

/**
 * Flatten selected layer keys of a cell into polygons (db units), capped.
 * Each polygon: { key, xy: Float64Array }. Returns { polys, truncated }.
 */
function flattenCell(lib, name, keySet, cap = 300000) {
  const polys = []; let truncated = false;
  const walk = (nm, t, depth) => {
    if (truncated) return; const st = lib.structs.get(nm); if (!st || depth > 64) return;
    for (const el of st.els) {
      const key = `${el.layer}/${el.dt}`; if (keySet && !keySet.has(key)) continue;
      const shapes = el.k === 'P' ? pathPolys(el.xy, el.width, el.pathtype, el.bgn, el.end) : [el.xy];
      for (const xy of shapes) {
        if (polys.length >= cap) { truncated = true; return; }
        const o = new Float64Array(xy.length);
        for (let i = 0; i < xy.length; i += 2) { o[i] = t[0] * xy[i] + t[2] * xy[i + 1] + t[4]; o[i + 1] = t[1] * xy[i] + t[3] * xy[i + 1] + t[5]; }
        polys.push({ key, xy: o });
      }
    }
    for (const r of st.refs) for (const rt of refPlacements(r)) { walk(r.sname, tMul(t, rt), depth + 1); if (truncated) return; }
  };
  walk(name, [1, 0, 0, 1, 0, 0], 0);
  return { polys, truncated };
}


function elBoxes(lib, st) {
  const m = lib._elBoxes || (lib._elBoxes = new Map()); let a = m.get(st.name); if (a) return a;
  a = new Float64Array(st.els.length * 4);
  st.els.forEach((el, i) => { const b = xyBbox(el.xy), w = el.k === 'P' ? Math.abs(el.width) / 2 + Math.max(el.bgn || 0, el.end || 0, 0) : 0; a[4 * i] = b[0] - w; a[4 * i + 1] = b[1] - w; a[4 * i + 2] = b[2] + w; a[4 * i + 3] = b[3] + w; });
  m.set(st.name, a); return a;
}
/** Union bbox (db) of a cell over the selected keys (memoised per key-set string). */
function cellKeyBbox(lib, name, keySet) {
  const tag = keySet ? [...keySet].sort().join(',') : '*';
  const m = lib._kbMemo || (lib._kbMemo = new Map()); const k = name + '|' + tag;
  if (m.has(k)) return m.get(k);
  let bb = null;
  for (const [key, e] of cellStats(lib, name)) { if (keySet) { const [L, D] = key.split('/'); if (!keySet.has(key) && !keySet.has(L + '/*')) continue; } bb = bbUnion(bb, e.bbox); }
  m.set(k, bb); return bb;
}
/**
 * Flatten only what intersects `view` ([x1,y1,x2,y2] in the cell's db coords), capped.
 * Instances whose bbox is below `minSizeDb` are emitted as their bbox rectangle (LOD).
 */
function flattenCellView(lib, name, keySet, view, cap = 120000, minSizeDb = 0) {
  const polys = []; let truncated = false;
  const hit = bb => bb && bb[0] <= view[2] && bb[2] >= view[0] && bb[1] <= view[3] && bb[3] >= view[1];
  const walk = (nm, t, depth) => {
    if (truncated || depth > 64) return; const st = lib.structs.get(nm); if (!st) return;
    const EB = elBoxes(lib, st);
    for (let ei = 0; ei < st.els.length; ei++) {
      const el = st.els[ei];
      if (keySet && !keySet.has(`${el.layer}/${el.dt}`) && !keySet.has(`${el.layer}/*`)) continue;
      { // cheap reject on the transformed element bbox before allocating anything
        const x1 = EB[4 * ei], y1 = EB[4 * ei + 1], x2 = EB[4 * ei + 2], y2 = EB[4 * ei + 3];
        const ax = t[0] * x1 + t[2] * y1 + t[4], bx = t[0] * x2 + t[2] * y2 + t[4], cx = t[0] * x1 + t[2] * y2 + t[4], dx = t[0] * x2 + t[2] * y1 + t[4];
        const ay = t[1] * x1 + t[3] * y1 + t[5], by = t[1] * x2 + t[3] * y2 + t[5], cy = t[1] * x1 + t[3] * y2 + t[5], dy = t[1] * x2 + t[3] * y1 + t[5];
        if (Math.max(ax, bx, cx, dx) < view[0] || Math.min(ax, bx, cx, dx) > view[2] || Math.max(ay, by, cy, dy) < view[1] || Math.min(ay, by, cy, dy) > view[3]) continue;
      }
      const shapes = el.k === 'P' ? pathPolys(el.xy, el.width, el.pathtype, el.bgn, el.end) : [el.xy];
      for (const xy of shapes) {
        const o = new Float64Array(xy.length);
        for (let i = 0; i < xy.length; i += 2) { o[i] = t[0] * xy[i] + t[2] * xy[i + 1] + t[4]; o[i + 1] = t[1] * xy[i] + t[3] * xy[i + 1] + t[5]; }
        if (!hit(xyBbox(o))) continue;
        if (polys.length >= cap) { truncated = true; return; }
        polys.push({ key: `${el.layer}/${el.dt}`, xy: o });
      }
    }
    for (const r of st.refs) {
      const cbb = cellKeyBbox(lib, r.sname, keySet); if (!cbb) continue;
      for (const rt of refPlacements(r)) {
        const T = tMul(t, rt), bb = tBbox(T, cbb);
        if (!hit(bb)) continue;
        if (Math.max(bb[2] - bb[0], bb[3] - bb[1]) < minSizeDb) {
          if (polys.length >= cap) { truncated = true; return; }
          polys.push({ key: 'lod', xy: new Float64Array([bb[0], bb[1], bb[2], bb[1], bb[2], bb[3], bb[0], bb[3]]) });
        } else walk(r.sname, T, depth + 1);
        if (truncated) return;
      }
    }
  };
  walk(name, [1, 0, 0, 1, 0, 0], 0);
  return { polys, truncated };
}

if (typeof module !== 'undefined') module.exports = { cellKeyBbox, flattenCellView, parseGdsLibrary, cellStats, cellUsage, flattenCell, polyAreaSigned, pathArea, refPlacements, tBbox, bbUnion, xyBbox };

/* =====================================================================
   EBL Estimator v2 — core logic (no DOM)
   Parsers: SDF, JDF, v30, BEAMER log, BEAMER flow (.ftxt), JEOL wrtest CSV
   Joins GDS geometry to JDF patterns, models dose distribution
   (ChipPlace dose series / PEC density model / datatype classes),
   and computes writing time with a model calibrated to JEOL wrtest.
   Depends on gds_core.js (parseGdsLibrary, cellStats, …).
   ===================================================================== */

/* ---------------------------- utilities ---------------------------- */
function stem(name) { return String(name || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '').toLowerCase(); }
function basename(name) { return String(name || '').split(/[\\/]/).pop(); }
function stripSemi(line) { const i = line.indexOf(';'); return (i >= 0 ? line.slice(0, i) : line).trim(); }
function hms(s) { const p = String(s).trim().split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; }
function fmtHMS(sec) {
  if (sec == null || !isFinite(sec)) return '—';
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
function pctDecode(s) { try { return decodeURIComponent(String(s).replace(/\+/g, '%2B')); } catch (e) { return s; } }

/* ------------------------- time-model constants ------------------------
   Every constant below was fitted to / read from JEOL wrtest CSVs
   (BioNWire/EBL/*.csv, JBX-9500FS at DTU Nanolab). See PLAN_v2.md §4.   */
const TIME_MODEL = {
  figureOverheadS: 1.2e-6,     // per SPA figure (fit across ChipV6, ChipV6_El, ChipV7_sq within CSV 1 s rounding)
  stageMoveS: 0.49,            // per exposure-field stage move (18032026: 1161 s / 2364 moves)
  stageLayerS: 6,              // per layer (layer stage time − path stage time = 6 s in every CSV)
  initialCurrntS: 10,          // INITIAL CALIB #CURRNT
  initialHeimapS: 240,         // INITIAL CALIB #HEIMAP (present in every CSV)
  cyclicPeriodS: 296,          // DRF5M/DTU5M: count = floor(work / 296 s) + 1  (18032026 129, ShapeMatrix_v2 5, ChipV7 1 ✓; NW_5doses_V2 7 vs 8)
  cyclicCycleS: 16,            // CURRNT 10 s + DRIFT 6 s (+TEMP ≈0)
  ft01PerFieldS: 30,           // FT01: per-field alignment (not CSV-verified)
  cassettePreS: 10,            // cassette preprocessing
  currentChangeS: 96,          // extra preprocessing when CALPRM changes vs previous layer (FWTrial1 L2: 1:46)
  layerEndS: 1,                // path total → layer total residual
  dataTransferS: 1,
  minShotNs: 10,               // 100 MHz scan limit
  stdcurOverCalprm: 1.1,       // STDCUR ≈ 1.1 × CALPRM nominal (12→13.2, 60→66/66.6)
};

/* ============================== SDF ============================== */
function parseSDF(text) {
  const lines = text.split(/\r?\n/).map(stripSemi);
  let magazineName = 'WAFER';
  for (const ln of lines) { const m = /MAGAZIN\s+'([^']+)'/i.exec(ln); if (m) { magazineName = m[1]; break; } }
  const starts = []; lines.forEach((ln, i) => { if (/^#\d+\b/.test(ln)) starts.push(i); });
  const sequences = [];
  starts.forEach((st, idx) => {
    const block = lines.slice(st, idx + 1 < starts.length ? starts[idx + 1] : lines.length);
    const seq = { seqNum: idx + 1, shelf: parseInt(/^#(\d+)/.exec(block[0])[1], 10), slot: null, jdfFile: null, jdfLayer: 1,
      calprm: null, beamCurrentNA: null, ffocus: false, doseUCcm2: null, shotValue: null, pitchNm: null, offsetUm: [0, 0], glmdet: null, chipal: null };
    for (const ln of block) {
      let m;
      if ((m = /^%(\S+)/.exec(ln))) seq.slot = m[1];
      else if ((m = /^JDF\s+'([^']+)'\s*,\s*(\d+)/i.exec(ln))) { seq.jdfFile = m[1]; seq.jdfLayer = parseInt(m[2], 10); }
      else if ((m = /^CALPRM\s+'([^']+)'/i.exec(ln))) { seq.calprm = m[1]; const c = /([\d.]+)na_ap\d+/i.exec(m[1]); seq.beamCurrentNA = c ? parseFloat(c[1]) : null; }
      else if (/^FFOCUS\b/i.test(ln)) seq.ffocus = true;
      else if ((m = /^GLMDET\s+(\S+)/i.exec(ln))) seq.glmdet = m[1];
      else if ((m = /^CHIPAL\s+(\S+)/i.exec(ln))) seq.chipal = m[1];
      else if ((m = /^RESIST\s+([\d.]+)/i.exec(ln))) seq.doseUCcm2 = parseFloat(m[1]);
      else if ((m = /^SHOT\s+A\s*,\s*(\d+)/i.exec(ln))) { seq.shotValue = parseInt(m[1], 10); seq.pitchNm = seq.shotValue * 0.25; }
      else if ((m = /^OFFSET\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/i.exec(ln))) seq.offsetUm = [parseFloat(m[1]), parseFloat(m[2])];
    }
    sequences.push(seq);
  });
  return { magazineName, sequences };
}

/* ============================== JDF ============================== */
function parseJDF(text) {
  const lines = text.split(/\r?\n/).map(stripSemi);
  const r = { jobName: 'WAFER', substrateSizeInches: 4, glmpos: null, path: null, arrays: [], layers: {}, modulations: {} };
  let arr = null, curLayer = null, modName = null, modAcc = [];
  const flushMod = () => {
    if (!modName) return;
    const tbl = {}; const re = /\(\s*(\d+)\s*,\s*(-?[\d.]+)\s*\)/g; let m; const s = modAcc.join(' ');
    while ((m = re.exec(s)) !== null) tbl[parseInt(m[1], 10)] = parseFloat(m[2]);
    r.modulations[modName] = tbl; modName = null; modAcc = [];
  };
  const layerObj = n => (r.layers[n] = r.layers[n] || { patterns: {}, stdcurNA: null, spprm: null });
  for (const ln of lines) {
    if (!ln) continue;
    if (modName !== null) { if (ln.startsWith('-')) { modAcc.push(ln.slice(1)); continue; } flushMod(); }
    let m;
    if ((m = /JOB\/W\s+'([^']+)'\s*,\s*(\d+)/i.exec(ln))) { r.jobName = m[1]; r.substrateSizeInches = parseInt(m[2], 10); continue; }
    if ((m = /GLMPOS\s+P\s*=\s*\((-?[\d.]+)\s*,\s*(-?[\d.]+)\)\s*,\s*Q\s*=\s*\((-?[\d.]+)\s*,\s*(-?[\d.]+)\)/i.exec(ln))) { r.glmpos = { P: [+m[1], +m[2]], Q: [+m[3], +m[4]] }; continue; }
    if ((m = /^PATH\s+(\S+)/i.exec(ln))) { r.path = m[1]; continue; }
    if ((m = /ARRAY\s*\(\s*(-?[\d.]+)\s*,\s*(\d+)\s*,\s*(-?[\d.]+)\s*\)\s*\/\s*\(\s*(-?[\d.]+)\s*,\s*(\d+)\s*,\s*(-?[\d.]+)\s*\)/i.exec(ln))) {
      if (arr) r.arrays.push(arr);
      arr = { x0: +m[1], Nx: +m[2], dx: +m[3], y0: +m[4], Ny: +m[5], dy: +m[6], assignments: [], skip: [] }; continue;
    }
    if (/^(AEND|PEND)\b/i.test(ln)) { if (arr) { r.arrays.push(arr); arr = null; } continue; }
    if ((m = /ASSIGN\s+P\((\d+)\)\s*->\s*(.*)/i.exec(ln))) {
      if (!arr) continue;
      const rhs = m[2]; const wildcard = /\(\s*\*\s*,\s*\*\s*\)/.test(rhs);
      let col = null, row = null;
      if (!wildcard) { const p = /\(\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(rhs); if (p) { col = +p[1]; row = +p[2]; } }
      const mod = /\b(MOD\w+|SHOT\w+)\b/.exec(rhs);
      arr.assignments.push({ patternIndex: +m[1], wildcard, col, row, modulation: mod ? mod[1] : null }); continue;
    }
    if ((m = /^SKIP\s*\((\d+)\s*,\s*(\d+)\)/i.exec(ln))) { if (arr) arr.skip.push([+m[1], +m[2]]); continue; }
    if ((m = /^LAYER\s+(\d+)/i.exec(ln))) { curLayer = +m[1]; layerObj(curLayer); continue; }
    if ((m = /^P\((\d+)\)\s+'([^']+)'/i.exec(ln))) { layerObj(curLayer == null ? 1 : curLayer).patterns[+m[1]] = { v30File: m[2] }; continue; }
    if ((m = /^SPPRM\s+(.*)/i.exec(ln))) { layerObj(curLayer == null ? 1 : curLayer).spprm = m[1]; continue; }
    if ((m = /^STDCUR\s+([\d.]+)/i.exec(ln))) { layerObj(curLayer == null ? 1 : curLayer).stdcurNA = parseFloat(m[1]); continue; }
    if ((m = /^(MOD\w+|SHOT\w+)\s*:\s*MODULAT\s*(.*)/i.exec(ln))) { modName = m[1]; modAcc = [m[2]]; continue; }
  }
  flushMod(); if (arr) r.arrays.push(arr);
  // positions (SKIP applied to wildcard assignments)
  for (const a of r.arrays) {
    const skip = new Set(a.skip.map(([c, w]) => `${c},${w}`));
    for (const as of a.assignments) {
      as.positionsUm = [];
      if (as.wildcard) { for (let c = 1; c <= a.Nx; c++) for (let w = 1; w <= a.Ny; w++) if (!skip.has(`${c},${w}`)) as.positionsUm.push([a.x0 + (c - 1) * a.dx, a.y0 - (w - 1) * a.dy]); }
      else if (as.col != null) as.positionsUm.push([a.x0 + (as.col - 1) * a.dx, a.y0 - (as.row - 1) * a.dy]);
    }
  }
  return r;
}
/** JEOL MODULAT: rank → dose factor = 1 + value/100 (verified vs wrtest: NW_5doses, 18032026). */
function modFactors(table) {
  const out = {}; if (!table) return out;
  for (const k of Object.keys(table)) out[k] = 1 + table[k] / 100;
  return out;
}

/* ============================== v30 ============================== */
function readV30(bytes) {
  const lim = Math.min(100, bytes.length); let idx = -1;
  for (let i = 0; i + 6 <= lim; i++) if (bytes[i] === 74 && bytes[i + 1] === 69 && bytes[i + 2] === 79 && bytes[i + 3] === 76 && bytes[i + 4] === 53 && bytes[i + 5] === 50) { idx = i; break; }
  if (idx < 0) throw new Error("Not a JEOL52 file ('JEOL52' marker missing)");
  let head = ''; for (let i = 0; i < idx; i++) head += String.fromCharCode(bytes[i]);
  // BEAMER writes "A[res^2]:<area>" in the header block (byte ~4163 in every file checked); callers may pass only the first 64 KB
  let txt = ''; for (let i = 0; i < Math.min(bytes.length, 65536); i++) txt += String.fromCharCode(bytes[i]);
  const m = /A\[res\^2\]:([\d.]+)/.exec(txt);
  const areaNm2 = m ? parseFloat(m[1]) : null;
  return { designId: head.trim(), areaNm2, areaUm2: areaNm2 != null ? areaNm2 / 1e6 : null };
}

/* ============================ BEAMER log ============================ */
const RX = {
  jStart: /Format JEOL52 started/g, jEnd: /Format JEOL52 (?:completed|failed)/g,
  patFile: /Pattern Filename:\s*(.+)/i,
  jfLL: /Job Frame Lower Left\s*\(x\/y\)\[um\]:\s*(-?[\d.]+)\s*\/\s*(-?[\d.]+)/i,
  jfUR: /Job Frame Upper Right\s*\(x\/y\)\[um\]:\s*(-?[\d.]+)\s*\/\s*(-?[\d.]+)/i,
  extent: /Region Extent\s*\[um\]:\s*\((-?[\d.e+]+),\s*(-?[\d.e+]+)\)\s*,\s*\((-?[\d.e+]+),\s*(-?[\d.e+]+)\)/gi,
  nFields: /Number of Fields\s+(\d+)/i, area: /Area\s*\(in um2\):\s*([\d.e+-]+)/gi,
  bbox: /Bbox\s*\(in um\)\s*:\s*\((-?[\d.e+]+),\s*(-?[\d.e+]+)\)\s*,\s*\((-?[\d.e+]+),\s*(-?[\d.e+]+)\)/gi,
  features: /Total number of decompacted Features\s+(\d+)/i,
  fieldSize: /Field Size \(x\/y\)\[um\]:\s*([\d.]+)\s*\/\s*([\d.]+)/i,
  shotPitchUm: /Shot Pitch \[um\]:\s*([\d.]+)/i,
  modName: /Shot Time Modulation Table Name:\s*(\S+)/i,
};
function allMatches(re, s) { const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); const o = []; let m; while ((m = r.exec(s)) !== null) o.push(m); return o; }

/** Steps that precede an export block in the same BEAMER session (walk back in the log). */
function logChainBefore(text, blkStart) {
  const pre = text.slice(0, blkStart);
  const sess = Math.max(pre.lastIndexOf('Session started'), 0);
  const seg = pre.slice(sess);
  const steps = []; const re = /^\s*(Read GDSII|Extract|Healing|ChipPlace|Proximity Effect Correction|Merge|Split|Format JEOL52|Bias)\b[^\n]*started/gm; let m;
  while ((m = re.exec(seg)) !== null) steps.push({ kind: m[1], at: m.index });
  steps.forEach((s, i) => { s.body = seg.slice(s.at, i + 1 < steps.length ? steps[i + 1].at : seg.length); });
  // keep only the steps after the previous Format JEOL52 export (the chain feeding this one)
  let lastExp = -1; steps.forEach((s, i) => { if (s.kind === 'Format JEOL52') lastExp = i; });
  const chain = steps.slice(lastExp + 1);
  const gdsAll = [...seg.matchAll(/Read GDSII input file:\s*(.+)/g)].map(x => x[1].trim());
  const out = { gdsFile: gdsAll.length ? basename(gdsAll[gdsAll.length - 1]) : null, extracts: [], pec: null, chipPlaceAreaRatio: null };
  let lastArea = null;
  for (const s of chain) {
    const areas = allMatches(RX.area, s.body); const a = areas.length ? parseFloat(areas[areas.length - 1][1]) : null;
    if (s.kind === 'Extract') { const ls = /Layer Set\s*:\s*(.+)/.exec(s.body); out.extracts.push({ layerSet: ls ? ls[1].trim() : '*', areaUm2: a }); }
    if (s.kind === 'ChipPlace' && lastArea) out.chipPlaceAreaRatio = (out.chipPlaceAreaRatio || 1) * (a / lastArea);
    if (s.kind === 'Proximity Effect Correction') {
      const b = /Equivalent Beta\[um\]:\s*([\d.]+),\s*Equivalent Eta\s*:\s*([\d.]+)/.exec(s.body);
      const bb = /BETA\s*=\s*([\d.]+)/i.exec(s.body), ee = /ETA\s*=\s*([\d.]+)/i.exec(s.body);
      const dt = {}; const dtm = /Dosetable:([\s\S]*?)(?:\n\s*\n|Dose Accuracy)/.exec(s.body);
      if (dtm) for (const x of dtm[1].matchAll(/(\d+):\s*([\d.]+)/g)) dt[+x[1]] = parseFloat(x[2]);
      const nd = /Number Doseclasses:\s*(\d+)/.exec(s.body);
      out.pec = { beta: b ? +b[1] : bb ? +bb[1] : null, eta: b ? +b[2] : ee ? +ee[1] : null, doseTable: dt, nClasses: nd ? +nd[1] : null,
        shortRange: !/Short Range Correction OFF/i.test(s.body) };
    }
    if (a != null) lastArea = a;
  }
  if (!out.extracts.length) { // re-export of an earlier chain (e.g. Heal → export → PEC → export): use the session's last Extract
    for (const s of steps) if (s.kind === 'Extract') { const ls = /Layer Set\s*:\s*(.+)/.exec(s.body); out.extracts = [{ layerSet: ls ? ls[1].trim() : '*', areaUm2: null }]; }
  }
  return out;
}
function buildLogIndex(logFiles) {
  const index = new Map();
  for (const { name, text } of logFiles) {
    const starts = allMatches(RX.jStart, text).map(m => m.index);
    const ends = allMatches(RX.jEnd, text).map(m => m.index + m[0].length);
    starts.forEach((bs, i) => {
      let be = i + 1 < starts.length ? starts[i + 1] : text.length;
      const e = ends.find(x => x > bs); if (e != null && e < be) be = e;
      const block = text.slice(bs, be);
      const pm = RX.patFile.exec(block); if (!pm) return;
      const raw = basename(pm[1].trim()); const key = raw.toLowerCase();
      const ext = allMatches(RX.extent, block).map(m => [+m[1], +m[2], +m[3], +m[4]]);
      const ll = RX.jfLL.exec(block), ur = RX.jfUR.exec(block);
      const areas = allMatches(RX.area, block), bbs = allMatches(RX.bbox, block);
      const nf = RX.nFields.exec(block), ft = RX.features.exec(block), fs = RX.fieldSize.exec(block), sp = RX.shotPitchUm.exec(block), mn = RX.modName.exec(block);
      const entry = {
        logFile: name, v30File: raw, failed: /Format JEOL52 failed/.test(block),
        jobFrame: ll && ur ? [+ll[1], +ll[2], +ur[1], +ur[2]] : null, regionExtents: ext,
        nFields: nf ? +nf[1] : null, areaUm2: areas.length ? parseFloat(areas[areas.length - 1][1]) : null,
        bbox: bbs.length ? bbs[bbs.length - 1].slice(1, 5).map(Number) : null,
        features: ft ? +ft[1] : null, fieldSizeUm: fs ? +fs[1] : null, shotPitchUm: sp ? +sp[1] : null, modTable: mn ? mn[1] : null,
        chain: logChainBefore(text, bs),
      };
      const old = index.get(key);
      if (!old || ext.length >= old.regionExtents.length) index.set(key, entry);
    });
  }
  return index;
}
function lookupLog(index, v30Name) {
  if (!index || !v30Name) return null;
  return index.get(basename(v30Name).toLowerCase()) || null;
}

/* ============================ BEAMER flow (.ftxt) ============================ */
function parseFtxt(text) {
  const nodes = new Map(); let cur = null, flowName = '';
  for (const raw of text.split(/\r?\n/)) {
    const ln = raw.trimEnd();
    let m;
    if ((m = /^FLOW\s+(.*)/.exec(ln))) { flowName = m[1].trim(); continue; }
    if ((m = /^NODE\s+(\w+)/.exec(ln))) { cur = { type: m[1], params: {}, inPorts: [], chipArrays: [], chipValues: [] }; continue; }
    if (!cur) continue;
    if (/^ENDNODE/.test(ln)) { if (cur.id != null) nodes.set(cur.id, cur); cur = null; continue; }
    if ((m = /^IN_PORT\[(\d+)\]\s*=\s*(\d+)\s*,/.exec(ln))) { cur.inPorts.push(+m[2]); continue; }
    if ((m = /^ID\s*=\s*(\d+)/.exec(ln))) { cur.id = +m[1]; continue; }
    if (/^ARRAY_VALUES/.test(ln)) { cur.chipArrays.push({}); cur._blk = 'A'; continue; }
    if (/^CHIP_VALUES/.test(ln)) { cur.chipValues.push({}); cur._blk = 'C'; continue; }
    if ((m = /^([A-Za-z0-9_\-]+)\s*=\s*(.*)$/.exec(ln))) {
      const k = m[1].trim(), v = pctDecode(m[2].trim());
      if (cur._blk === 'A' && /^ARRAY_/.test(k)) cur.chipArrays[cur.chipArrays.length - 1][k] = v;
      else if (cur._blk === 'C' && /^CHIP_/.test(k)) cur.chipValues[cur.chipValues.length - 1][k] = v;
      else cur.params[k] = v;
    }
  }
  return { flowName, nodes };
}
/** "6(1), 7(1)" → ['6/1','7/1'];  '*' → null (all);  "6" → '6/*' */
function parseLayerSet(s) {
  if (!s || /^\s*\*\s*$/.test(s)) return null;
  const out = [];
  for (const part of s.split(',')) {
    const m = /^\s*(\d+)\s*(?:\(\s*([\d*]+)\s*\))?\s*$/.exec(part); if (!m) continue;
    out.push(`${m[1]}/${m[2] == null ? '*' : m[2]}`);
  }
  return out.length ? out : null;
}
function chipPlaceCopies(node) {
  const copies = [];
  const arrays = new Map(node.chipArrays.map(a => [String(a.ARRAY_ID || '1'), a]));
  for (const cv of node.chipValues) {
    const a = arrays.get(String(cv.CHIP_ARRAYID || '1')) || {};
    const px = +a.ARRAY_PITCHX || 0, py = +a.ARRAY_PITCHY || 0, ox = (+a.ARRAY_POSX || 0) + (+cv.CHIP_OFFSETX || 0), oy = (+a.ARRAY_POSY || 0) + (+cv.CHIP_OFFSETY || 0);
    const pos = String(cv.CHIP_ARRAYPOS || '');
    const ents = [...pos.matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*x?\s*([\d.]+))?\s*\)/g)];
    if (ents.length) for (const e of ents) copies.push({ dx: ox + (+e[1] - 1) * px, dy: oy - (+e[2] - 1) * py, factor: e[3] != null ? parseFloat(e[3]) : 1 });
    else { const nx = +a.ARRAY_REPX || 1, ny = +a.ARRAY_REPY || 1; for (let i = 1; i <= nx; i++) for (let j = 1; j <= ny; j++) copies.push({ dx: ox + (i - 1) * px, dy: oy - (j - 1) * py, factor: 1 }); }
  }
  return copies.length ? copies : [{ dx: 0, dy: 0, factor: 1 }];
}
/**
 * Resolve the geometry recipe for one exported v30: list of components
 * { gdsFile, cell, layerKeys, copies:[{dx,dy,factor}], pec:{beta,eta}|null }.
 */
function resolveFlow(flow, v30Name) {
  const want = basename(v30Name).toLowerCase();
  let exp = null;
  for (const n of flow.nodes.values()) if (n.type === 'Export' && basename(n.params.FILE_NAME || '').toLowerCase() === want) exp = n;
  if (!exp) return null;
  const walk = (id, depth) => {
    const n = flow.nodes.get(id); if (!n || depth > 50) return [];
    const ins = n.inPorts.flatMap(src => walk(src, depth + 1));
    switch (n.type) {
      case 'Import': return [{ gdsFile: basename(n.params.FILE_NAME || ''), cell: null, layerKeys: parseLayerSet(n.params.LAYERSET), copies: [{ dx: 0, dy: 0, factor: 1 }], pec: null }];
      case 'Extract': return ins.map(c => ({ ...c, cell: n.params.CELLNAME || c.cell, layerKeys: parseLayerSet(n.params.LAYERSET) || c.layerKeys, extractType: n.params.EXTRACT_TYPE }));
      case 'ChipPlace': { const cp = chipPlaceCopies(n); return ins.map(c => ({ ...c, copies: c.copies.flatMap(a => cp.map(b => ({ dx: a.dx + b.dx, dy: a.dy + b.dy, factor: a.factor * b.factor }))) })); }
      case 'PEC': return ins.map(c => ({ ...c, pec: { beta: +n.params.BETA || null, eta: +n.params.ETA || null } }));
      default: return ins; // Healing, Merge, Split, Bias, FDA … pass through (Merge concatenates)
    }
  };
  const p = exp.params;
  return {
    v30File: basename(p.FILE_NAME), components: walk(exp.id, 0),
    export: { fieldSizeUm: +p.FIELD_SIZE_X || null, subfieldUm: +p.FLOATING_SUBFIELDSIZE || +p.SUBFIELD_SIZE_X || null, modTable: p.SHOT_TIME_MODULATION_TABLE_NAME || null,
      doseMapping: p.DOSE_MAPPING || null, shotPitchRes: +p.SHOT_PITCH_MINRES || null, resolutionNm: +p.RESOLUTION || null },
  };
}

/* ============================ JEOL wrtest CSV ============================ */
function parseWrtestCSV(text) {
  if (!/wrtest/i.test(text.slice(0, 300))) return null;
  const rows = text.split(/\r?\n/).map(l => l.split(',').map(x => x.replace(/^"|"$/g, '').trim()));
  const res = { totals: {}, layers: [] }; let sec = 'top', layer = null, pat = null, path = null;
  for (const r of rows) {
    const k = r[0]; if (!k) continue; const v = r[1];
    if (k === 'LAYER') { layer = { n: +v, patterns: [], paths: [] }; res.layers.push(layer); sec = 'layer'; continue; }
    if (k === 'PATTERN') { pat = { n: +v }; layer.patterns.push(pat); sec = 'pattern'; continue; }
    if (k === 'PATH') { path = { n: +v }; layer.paths.push(path); sec = 'path'; continue; }
    if (k === 'Magazine ending') { sec = 'end'; continue; }
    const tgt = sec === 'top' ? res.totals : sec === 'layer' ? layer : sec === 'pattern' ? pat : sec === 'path' ? path : null;
    if (!tgt || k.startsWith('#')) continue;
    if (/time/i.test(k) && /^\d+:\d\d:\d\d$/.test(v)) tgt[k] = hms(v);
    else if (/count|current|sens|step|psec|No\.|Shot count/i.test(k) && v !== '' && !isNaN(+v)) tgt[k] = +v;
    else tgt[k] = v;
  }
  return res;
}

/* ============================ PEC density model ============================
   BEAMER long-range PEC:  f(ρ) = (1 + η) / (1 + 2ηρ),  ρ = pattern density
   convolved with the backscatter Gaussian exp(−r²/β²)/(πβ²).
   Checked against ChipV7_sq log dose table: η = 0.631 → f(0) = 1.631
   (log max 1.628), f(1) = 0.721 (log min 0.7201).                         */
function rasterizeDensity(lib, cell, keySet, bboxDb, cellUm, copies, maxCells = 2048) {
  const k = lib.dbUnitM * 1e6; // db → µm
  // world bbox in µm including copies
  let bx1 = Infinity, by1 = Infinity, bx2 = -Infinity, by2 = -Infinity;
  for (const c of copies) { bx1 = Math.min(bx1, bboxDb[0] * k + c.dx); by1 = Math.min(by1, bboxDb[1] * k + c.dy); bx2 = Math.max(bx2, bboxDb[2] * k + c.dx); by2 = Math.max(by2, bboxDb[3] * k + c.dy); }
  const W = bx2 - bx1, H = by2 - by1;
  let g = Math.max(cellUm, W / maxCells, H / maxCells);
  const nx = Math.max(1, Math.ceil(W / g)), ny = Math.max(1, Math.ceil(H / g));
  const grids = copies.map(() => new Float32Array(nx * ny)); // area µm² per cell, per copy (for dose-factor bookkeeping)
  const statsMemo = new Map();
  const gDb = g / k;
  const deposit = (grid, x, y, a) => { // x,y µm world
    const i = Math.min(nx - 1, Math.max(0, Math.floor((x - bx1) / g))), j = Math.min(ny - 1, Math.max(0, Math.floor((y - by1) / g)));
    grid[j * nx + i] += a;
  };
  const depositRect = (grid, x1, y1, x2, y2, a) => { // spread area a uniformly over rect (µm)
    const w = x2 - x1, h = y2 - y1;
    if (w <= 0 || h <= 0) { deposit(grid, (x1 + x2) / 2, (y1 + y2) / 2, a); return; }
    const i1 = Math.max(0, Math.floor((x1 - bx1) / g)), i2 = Math.min(nx - 1, Math.floor((x2 - bx1) / g));
    const j1 = Math.max(0, Math.floor((y1 - by1) / g)), j2 = Math.min(ny - 1, Math.floor((y2 - by1) / g));
    const dens = a / (w * h);
    for (let j = j1; j <= j2; j++) {
      const cy1 = by1 + j * g, oy = Math.min(y2, cy1 + g) - Math.max(y1, cy1); if (oy <= 0) continue;
      for (let i = i1; i <= i2; i++) { const cx1 = bx1 + i * g, ox = Math.min(x2, cx1 + g) - Math.max(x1, cx1); if (ox > 0) grid[j * nx + i] += dens * ox * oy; }
    }
  };
  /** Even-odd scanline fill (4 sub-rows per cell, exact x-overlap); deposits are rescaled to the exact area a. */
  const fillPolys = (grid, polys, a) => {
    const SUB = 4, acc = new Map(); let tot = 0;
    let y1 = Infinity, y2 = -Infinity; for (const p of polys) for (let q = 1; q < p.length; q += 2) { if (p[q] < y1) y1 = p[q]; if (p[q] > y2) y2 = p[q]; }
    const j1 = Math.max(0, Math.floor((y1 - by1) / g)), j2 = Math.min(ny - 1, Math.floor((y2 - by1) / g));
    const xs = [];
    for (let j = j1; j <= j2; j++) for (let s = 0; s < SUB; s++) {
      const y = by1 + (j + (s + 0.5) / SUB) * g; if (y < y1 || y > y2) continue;
      for (const p of polys) {
        xs.length = 0; const n = p.length;
        for (let q = 0; q < n; q += 2) {
          const xa = p[q], ya = p[q + 1], r = (q + 2) % n, xb = p[r], yb = p[r + 1];
          if ((ya <= y && yb > y) || (yb <= y && ya > y)) xs.push(xa + (y - ya) / (yb - ya) * (xb - xa));
        }
        xs.sort((u, v) => u - v);
        for (let m = 0; m + 1 < xs.length; m += 2) {
          const xa = xs[m], xb = xs[m + 1];
          const i1 = Math.max(0, Math.floor((xa - bx1) / g)), i2 = Math.min(nx - 1, Math.floor((xb - bx1) / g));
          for (let i = i1; i <= i2; i++) {
            const cx = bx1 + i * g, ov = Math.min(xb, cx + g) - Math.max(xa, cx);
            if (ov > 0) { const idx = j * nx + i, v = ov * g / SUB; acc.set(idx, (acc.get(idx) || 0) + v); tot += v; }
          }
        }
      }
    }
    if (tot <= 0) { const p = polys[0]; deposit(grid, p[0], p[1], a); return; }
    const sc = a / tot; for (const [idx, v] of acc) grid[idx] += v * sc;
  };
  const isAxisRect = xy => {
    if (xy.length !== 8) return false;
    for (let q = 0; q < 8; q += 2) { const r = (q + 2) % 8; if (xy[q] !== xy[r] && xy[q + 1] !== xy[r + 1]) return false; }
    return true;
  };
  let visited = 0;
  // per-structure cache of selected elements: [x1,y1,x2,y2,area] (db units)
  const elemCache = new Map(), elemSel = new Map();
  const elemsOf = (st) => {
    let c = elemCache.get(st.name); if (c) return c;
    const sel = st.els.filter(el => !keySet || keyMatch(keySet, el.layer, el.dt));
    elemSel.set(st.name, sel);
    c = new Float64Array(sel.length * 5);
    for (let i = 0; i < sel.length; i++) {
      const el = sel[i], xy = el.xy, n = xy.length;
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, ar = 0;
      for (let p = 0; p < n; p += 2) {
        const x = xy[p], y = xy[p + 1];
        if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
        const q = p + 2 < n ? p + 2 : 0; ar += x * xy[q + 1] - xy[q] * y;
      }
      const w = el.k === 'P' ? Math.abs(el.width) / 2 : 0;
      c[5 * i] = x1 - w; c[5 * i + 1] = y1 - w; c[5 * i + 2] = x2 + w; c[5 * i + 3] = y2 + w;
      c[5 * i + 4] = el.k === 'P' ? pathArea(xy, el.width, el.pathtype, el.bgn, el.end) : Math.abs(ar) / 2;
    }
    elemCache.set(st.name, c); return c;
  };
  const walk = (nm, t, depth, ci) => {
    const st = lib.structs.get(nm); if (!st || depth > 64) return;
    const grid = grids[ci], c = copies[ci];
    const E = elemsOf(st), det = Math.abs(t[0] * t[3] - t[1] * t[2]) * k * k;
    const a0 = t[0] * k, b0 = t[1] * k, c0 = t[2] * k, d0 = t[3] * k, ex = t[4] * k + c.dx, ey = t[5] * k + c.dy;
    const axis = t[1] === 0 && t[2] === 0;
    for (let i = 0; i < E.length; i += 5) {
      let x1, y1, x2, y2;
      if (axis) {
        const u1 = a0 * E[i] + ex, u2 = a0 * E[i + 2] + ex, v1 = d0 * E[i + 1] + ey, v2 = d0 * E[i + 3] + ey;
        x1 = u1 < u2 ? u1 : u2; x2 = u1 < u2 ? u2 : u1; y1 = v1 < v2 ? v1 : v2; y2 = v1 < v2 ? v2 : v1;
      } else {
        const xs = [E[i], E[i + 2], E[i], E[i + 2]], ys = [E[i + 1], E[i + 1], E[i + 3], E[i + 3]];
        x1 = y1 = Infinity; x2 = y2 = -Infinity;
        for (let q = 0; q < 4; q++) { const X = a0 * xs[q] + c0 * ys[q] + ex, Y = b0 * xs[q] + d0 * ys[q] + ey; if (X < x1) x1 = X; if (X > x2) x2 = X; if (Y < y1) y1 = Y; if (Y > y2) y2 = Y; }
      }
      const a = E[i + 4] * det;
      const i1 = Math.floor((x1 - bx1) / g), i2 = Math.floor((x2 - bx1) / g), j1 = Math.floor((y1 - by1) / g), j2 = Math.floor((y2 - by1) / g);
      if (i1 === i2 && j1 === j2 && i1 >= 0 && i1 < nx && j1 >= 0 && j1 < ny) { grid[j1 * nx + i1] += a; continue; } // common case: shape inside one cell
      const el = elemSel.get(st.name)[i / 5];
      if (axis && (el.k === 'X' || (el.k === 'B' && isAxisRect(el.xy)))) { depositRect(grid, x1, y1, x2, y2, a); continue; } // exact for rectangles
      // general polygon / path spanning several cells: scanline fill of the real outline (frames, L-shapes, text…)
      const shapes = el.k === 'P' ? pathPolys(el.xy, el.width, el.pathtype, el.bgn, el.end) : [el.xy];
      const pts = shapes.map(xy => { const o = new Float64Array(xy.length); for (let q = 0; q < xy.length; q += 2) { o[q] = a0 * xy[q] + c0 * xy[q + 1] + ex; o[q + 1] = b0 * xy[q] + d0 * xy[q + 1] + ey; } return o; });
      fillPolys(grid, pts, a);
    }
    visited += E.length / 5;
    for (const r of st.refs) {
      let cs = statsMemo.get(r.sname); if (!cs) { cs = cellStats(lib, r.sname); statsMemo.set(r.sname, cs); }
      let cbb = null, carea = 0;
      for (const [key, e] of cs) { const [L, D] = key.split('/'); if (keySet && !keyMatch(keySet, +L, +D)) continue; cbb = bbUnion(cbb, e.bbox); carea += e.area; }
      if (!cbb || carea === 0) continue;
      const small = Math.max(cbb[2] - cbb[0], cbb[3] - cbb[1]) * (r.mag || 1) < gDb;
      for (const rt of refPlacements(r)) {
        const T = tMul(t, rt);
        if (small) { const bb = tBbox(T, cbb); const a = carea * Math.abs(T[0] * T[3] - T[1] * T[2]) * k * k; depositRect(grid, bb[0] * k + c.dx, bb[1] * k + c.dy, bb[2] * k + c.dx, bb[3] * k + c.dy, a); visited++; }
        else walk(r.sname, T, depth + 1, ci);
      }
    }
  };
  copies.forEach((c, ci) => walk(cell, [1, 0, 0, 1, 0, 0], 0, ci));
  return { nx, ny, g, x0: bx1, y0: by1, grids, visited };
}
function keyMatch(keySet, L, D) { return keySet.has(`${L}/${D}`) || keySet.has(`${L}/*`); }
function gaussBlur(src, nx, ny, sigmaCells) {
  if (sigmaCells < 0.3) return Float32Array.from(src);
  const rad = Math.ceil(3 * sigmaCells), ker = new Float32Array(2 * rad + 1); let s = 0;
  for (let i = -rad; i <= rad; i++) { ker[i + rad] = Math.exp(-(i * i) / (2 * sigmaCells * sigmaCells)); s += ker[i + rad]; }
  for (let i = 0; i < ker.length; i++) ker[i] /= s;
  const tmp = new Float32Array(nx * ny), out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) { const row = j * nx; for (let i = 0; i < nx; i++) { let acc = 0; for (let q = -rad; q <= rad; q++) { const ii = i + q; if (ii >= 0 && ii < nx) acc += src[row + ii] * ker[q + rad]; } tmp[row + i] = acc; } }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { let acc = 0; for (let q = -rad; q <= rad; q++) { const jj = j + q; if (jj >= 0 && jj < ny) acc += tmp[jj * nx + i] * ker[q + rad]; } out[j * nx + i] = acc; }
  return out;
}
/** Dose-factor histogram from the PEC model: returns { meanFactor, hist: Map(factor→areaFraction), densityGrid } */
function pecModel(raster, beta, eta) {
  const { nx, ny, g, grids } = raster;
  const tot = new Float32Array(nx * ny); for (const gr of grids) for (let i = 0; i < tot.length; i++) tot[i] += gr[i];
  const cov = new Float32Array(nx * ny); const ca = g * g; for (let i = 0; i < cov.length; i++) cov[i] = Math.min(1, tot[i] / ca);
  const rho = gaussBlur(cov, nx, ny, beta / Math.SQRT2 / g);
  const f = new Float32Array(nx * ny); let wsum = 0, asum = 0;
  for (let i = 0; i < f.length; i++) { f[i] = (1 + eta) / (1 + 2 * eta * rho[i]); if (tot[i] > 0) { wsum += tot[i] * f[i]; asum += tot[i]; } }
  return { meanFactor: asum ? wsum / asum : 1, factorGrid: f, coverage: cov, total: tot };
}
/** Snap a set of {factor, weight} to the nearest MODULAT rank factors; returns [{rank, factor, weight}] */
function snapToRanks(items, modTbl) {
  const fac = modFactors(modTbl); const ranks = Object.keys(fac).map(Number);
  const out = new Map();
  for (const it of items) {
    let best = null, bd = Infinity;
    for (const r of ranks) { const d = Math.abs(fac[r] - it.factor); if (d < bd) { bd = d; best = r; } }
    const key = best == null ? `x${it.factor}` : best;
    const e = out.get(key) || { rank: best, factor: best == null ? it.factor : fac[best], weight: 0, wanted: it.factor };
    e.weight += it.weight; out.set(key, e);
  }
  return [...out.values()].sort((a, b) => a.factor - b.factor);
}


/** A MODULAT table that looks like a BEAMER PEC dose table (many ranks, negative and positive, a 0 % rank) → {eta, inferred}. */
function pecFromModulat(tbl) {
  if (!tbl) return null; const v = Object.values(tbl); if (v.length < 8) return null;
  const mn = Math.min(...v), mx = Math.max(...v); if (!(mn < 0 && mx > 0) || !v.some(x => Math.abs(x) < 0.05)) return null;
  const fmin = 1 + mn / 100; if (fmin <= 0.5) return null;
  const eta = (1 - fmin) / (2 * fmin - 1); // f(ρ=1) = (1+η)/(1+2η)
  return { eta, beta: null, inferred: true };
}

/* ============================ JEOL compiled magazine (.mgn) ============================
   Little-endian binary written by the JEOL preprocessing. Offsets verified on 9 mgn/CSV pairs:
   byte 16 = magazine total time (s, incl. material transport); byte 28 = magazine name;
   layer blocks (0x200-aligned, start with the magazine name): +40 material size (nm), +56 layer time (s, excl. transport);
   pattern records: 48 bytes before the bare "x.v30" name = int64 job-frame x, y (pm), int64 field count. */
function parseMgn(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const i32 = o => dv.getInt32(o, true), i64 = o => Number(dv.getBigInt64(o, true));
  const str = (o, n) => { let r = ''; for (let i = o; i < o + n && bytes[i]; i++) r += String.fromCharCode(bytes[i]); return r; };
  if (bytes.length < 0x1000) return null;
  const mag = str(28, 16); if (!mag || !/^[\x20-\x7e]+$/.test(mag)) return null;
  const res = { magazineName: mag, totalS: i32(16), layers: [], patterns: [], date: str(92, 12).trim() };
  for (let o = 0x1000; o + 64 <= bytes.length; o += 0x200) {
    if (str(o, mag.length + 1) !== mag || bytes[o + mag.length] !== 0) continue;
    const msz = i32(o + 40); if (!(msz > 1e6 && msz === i32(o + 44))) continue;
    res.layers.push({ offset: o, materialNm: msz, timeS: i32(o + 56) });
  }
  for (let o = 48; o + 5 <= bytes.length; o++) {
    if (bytes[o] !== 0x2e || bytes[o + 1] !== 0x76 || bytes[o + 2] !== 0x33 || bytes[o + 3] !== 0x30 || bytes[o + 4] !== 0) continue; // ".v30\0"
    let s = o; while (s > 0 && bytes[s - 1] >= 0x20 && bytes[s - 1] < 0x7f) s--;
    const name = str(s, o + 4 - s); if (!name || name.includes('/') || s < 48) continue;
    const fx = i64(s - 48), fy = i64(s - 40), nf = i64(s - 32);
    if (nf > 0 && nf < 1e7 && fx > 0) res.patterns.push({ v30File: name, frameUm: [fx / 1e6, fy / 1e6], fields: nf });
  }
  res.transportS = res.totalS - res.layers.reduce((a, L) => a + L.timeS, 0);
  return res;
}


/** Find the cell + layer-key subset whose area matches `target` µm² (rel. err ≤ 0.2 %). Prefers `preferCell`, then top cells. */
function fitSelectionToArea(lib, target, preferCell) {
  const k2 = (lib.dbUnitM * 1e6) ** 2;
  const cells = [...new Set([preferCell, ...lib.tops, ...lib.order].filter(Boolean))];
  let best = null;
  for (const cell of cells.slice(0, 200)) {
    const st = cellStats(lib, cell); const keys = [...st.keys()].filter(kk => st.get(kk).area > 0); if (!keys.length) continue;
    const areas = keys.map(kk => st.get(kk).area * k2); const total = areas.reduce((a, b) => a + b, 0);
    if (Math.abs(total - target) / target <= 0.002) { const r = { cell, keys: null, err: (total - target) / target, exact: true }; if (cell === preferCell || lib.tops.includes(cell)) return r; best = best || r; continue; }
    if (keys.length > 20) continue;
    // exhaustive subset sums (≤ 2^20), smallest error wins
    const n = keys.length; let bm = 0, be = Infinity;
    for (let m = 1; m < (1 << n); m++) { let a = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) a += areas[i]; const e = Math.abs(a - target) / target; if (e < be) { be = e; bm = m; } }
    if (be <= 0.002 && (!best || be < Math.abs(best.err))) best = { cell, keys: keys.filter((_, i) => bm & (1 << i)), err: be, exact: false };
  }
  return best;
}

/* ============================ GDS ↔ pattern join ============================ */
/** Pick a cell that contains the requested layers: prefer a top cell, then the one with the largest area. */
function pickCell(lib, layerKeys) {
  const ks = layerKeys ? new Set(layerKeys) : null;
  let best = null, bestA = -1;
  const cands = lib.tops.length ? lib.tops : lib.order;
  for (const nm of cands) {
    const st = cellStats(lib, nm); let a = 0;
    for (const [key, e] of st) { const [L, D] = key.split('/'); if (!ks || keyMatch(ks, +L, +D)) a += e.area; }
    if (a > bestA) { bestA = a; best = nm; }
  }
  return best;
}
/** Area / shapes / SPA / bbox of a (cell, layerKeys) selection; units µm. */
function selectionStats(lib, cell, layerKeys) {
  const st = cellStats(lib, cell); const k = lib.dbUnitM * 1e6; const ks = layerKeys ? new Set(layerKeys) : null;
  let area = 0, shapes = 0, spa = 0, bb = null; const perKey = [];
  for (const [key, e] of st) {
    const [L, D] = key.split('/'); if (ks && !keyMatch(ks, +L, +D)) continue;
    area += e.area; shapes += e.count; spa += e.spa || e.count; bb = bbUnion(bb, e.bbox);
    perKey.push({ key, areaUm2: e.area * k * k, shapes: e.count });
  }
  return { areaUm2: area * k * k, shapes, spa, bboxUm: bb ? bb.map(v => v * k) : null, bboxDb: bb, perKey };
}
/**
 * Geometry recipe for a v30, from (in priority order) a manual override, a BEAMER flow,
 * the BEAMER log chain, or a name heuristic. Returns { source, components, export }.
 */
function recipeFor(v30Name, ctx) {
  const ov = ctx.overrides && ctx.overrides[basename(v30Name).toLowerCase()];
  if (ov && ov.gdsFile) return { source: 'manual', components: [{ gdsFile: ov.gdsFile, cell: ov.cell || null, layerKeys: ov.layerKeys && ov.layerKeys.length ? ov.layerKeys : null, copies: ov.copies && ov.copies.length ? ov.copies : [{ dx: 0, dy: 0, factor: 1 }], pec: ov.pec || null }], export: {} };
  for (const fl of ctx.flows || []) { const r = resolveFlow(fl.flow, v30Name); if (r && r.components.length) return { source: `flow ${fl.name}`, components: r.components, export: r.export }; }
  const log = lookupLog(ctx.logIndex, v30Name);
  if (log && log.chain && (log.chain.gdsFile || ctx.gdsLibs.size === 1)) {
    const ch = log.chain; const keys = ch.extracts.length ? parseLayerSet(ch.extracts[ch.extracts.length - 1].layerSet) : null;
    const n = ch.chipPlaceAreaRatio ? Math.round(ch.chipPlaceAreaRatio) : 1;
    return { source: `log ${log.logFile}`, components: [{ gdsFile: ch.gdsFile, cell: null, layerKeys: keys, copies: Array.from({ length: n }, () => ({ dx: 0, dy: 0, factor: 1 })), pec: ch.pec, copiesUnknownDose: n > 1 }], export: { fieldSizeUm: log.fieldSizeUm, modTable: log.modTable } };
  }
  // name heuristic: a GDS cell or GDS file whose name matches the v30 stem
  const s = stem(v30Name);
  const near = (a, b) => a === b || (b.length >= 4 && (a.endsWith('_' + b) || a.endsWith(b) || b.endsWith('_' + a)));
  for (const pass of [0, 1]) for (const [gname, lib] of ctx.gdsLibs) {
    const eq = pass ? near : (a, b) => a === b;
    const cell = lib.order.find(c => eq(s, c.toLowerCase())) || (eq(s, stem(gname)) ? null : undefined);
    if (cell !== undefined) return { source: pass ? 'name match (prefix)' : 'name match', components: [{ gdsFile: gname, cell, layerKeys: null, copies: [{ dx: 0, dy: 0, factor: 1 }], pec: null }], export: {} };
  }
  return null;
}
function libFor(ctx, gdsFile) {
  if (!gdsFile) return ctx.gdsLibs.size === 1 ? [...ctx.gdsLibs.values()][0] : null;
  return ctx.gdsLibs.get(basename(gdsFile).toLowerCase()) || null;
}

/**
 * Analyse one JDF pattern: geometry, area, dose distribution, figures, fields.
 * Pure function of ctx; cached per v30 + modTable in ctx.patternCache.
 */
function analysePattern(v30Name, modName, jdf, ctx) {
  const cacheKey = `${basename(v30Name).toLowerCase()}|${modName || ''}|${jdf.jobName}`;
  if (ctx.patternCache.has(cacheKey)) return ctx.patternCache.get(cacheKey);
  const notes = [], warn = [];
  const v30 = ctx.v30s.get(stem(v30Name)) || null;
  const log = lookupLog(ctx.logIndex, v30Name);
  let recipe = recipeFor(v30Name, ctx);
  const modTbl = modName ? jdf.modulations[modName] : null;
  const fac = modFactors(modTbl); const rankFactors = Object.values(fac);

  // ---- name-matched GDS: verify (and if needed fit) the cell + layer selection against the v30 area ----
  if (recipe && /^name match/.test(recipe.source)) {
    const c0 = recipe.components[0], lib = libFor(ctx, c0.gdsFile);
    if (lib && v30 && v30.areaUm2) {
      const fit = fitSelectionToArea(lib, v30.areaUm2, c0.cell);
      if (fit) { c0.cell = fit.cell; c0.layerKeys = fit.keys; recipe.source += fit.exact ? ' · all layers = v30 area' : ` · layers fitted to v30 area (${(fit.err * 100).toFixed(2)} %)`; }
      else { warn.push(`${basename(v30Name)}: '${c0.gdsFile}' matched by name, but no cell/layer combination reproduces the v30 area — GDS not used. Map it in the editor or load the BEAMER flow.`); recipe = null; }
    } else if (lib) notes.push('GDS matched by name, not verified (no v30 loaded) — all layers of the top cell are used; BEAMER may have exported only some layers.');
  }

  // ---- geometry from GDS ----
  let gds = null;
  if (recipe) {
    const comps = [];
    for (const c of recipe.components) {
      const lib = libFor(ctx, c.gdsFile);
      if (!lib) { warn.push(`GDS '${c.gdsFile || '?'}' needed for ${basename(v30Name)} (${recipe.source}) is not loaded.`); continue; }
      lib.spaSubfieldDb = lib.spaSubfieldDb || (((recipe.export && recipe.export.subfieldUm) || 4.095) * 1e-6 / lib.dbUnitM);
      const cell = c.cell && lib.structs.has(c.cell) ? c.cell : pickCell(lib, c.layerKeys);
      if (c.cell && !lib.structs.has(c.cell)) warn.push(`Cell '${c.cell}' not found in ${c.gdsFile}; using '${cell}'.`);
      const s = selectionStats(lib, cell, c.layerKeys);
      if (!s.areaUm2) warn.push(`Selection ${cell} [${(c.layerKeys || ['all']).join(', ')}] in ${c.gdsFile || 'GDS'} has zero area.`);
      comps.push({ ...c, lib, cell, stats: s });
    }
    if (comps.length) {
      const area = comps.reduce((a, c) => a + c.stats.areaUm2 * c.copies.length, 0);
      const spa = comps.reduce((a, c) => a + c.stats.spa * c.copies.length, 0);
      const shapes = comps.reduce((a, c) => a + c.stats.shapes * c.copies.length, 0);
      let bb = null; for (const c of comps) if (c.stats.bboxUm) for (const cp of c.copies) bb = bbUnion(bb, [c.stats.bboxUm[0] + cp.dx, c.stats.bboxUm[1] + cp.dy, c.stats.bboxUm[2] + cp.dx, c.stats.bboxUm[3] + cp.dy]);
      gds = { comps, areaUm2: area, spa, shapes, bboxUm: bb };
    }
  }

  // ---- area: machine truth first ----
  let areaUm2 = null, areaSource = null;
  if (v30 && v30.areaUm2 != null) { areaUm2 = v30.areaUm2; areaSource = 'v30'; }
  else if (log && log.areaUm2 && !log.failed) { areaUm2 = log.areaUm2; areaSource = 'BEAMER log'; }
  else if (gds && gds.areaUm2) { areaUm2 = gds.areaUm2; areaSource = 'GDS'; notes.push('Area from GDS (sum of shapes; overlaps not merged — BEAMER Heal may give less).'); }
  let areaCheck = null;
  if (gds && gds.areaUm2 && areaUm2 && areaSource !== 'GDS') {
    areaCheck = (gds.areaUm2 - areaUm2) / areaUm2;
    if (Math.abs(areaCheck) > 0.02) warn.push(`${basename(v30Name)}: GDS area ×copies (${gds.areaUm2.toExponential(4)} µm²) differs from ${areaSource} (${areaUm2.toExponential(4)} µm²) by ${(areaCheck * 100).toFixed(1)} % — check cell/layer mapping or overlapping shapes.`);
  }

  // ---- dose distribution: [{factor, weight}] in units of area ----
  let dist = null, doseSource = null, pecInfo = null, pecInferred = false;
  if (gds) {
    const items = [];
    let usedPec = false;
    for (const c of gds.comps) {
      let pec = recipe.source === 'manual' ? c.pec : (c.pec || (log && log.chain && log.chain.pec) || null);
      if (!pec && recipe.source !== 'manual' && c.copies.every(cp => cp.factor === 1) && !(log && log.chain && log.chain.chipPlaceAreaRatio > 1) && pecFromModulat(modTbl)) { pec = pecFromModulat(modTbl); notes.push(`PEC inferred from ${modName}: η = ${pec.eta.toFixed(3)} from its minimum factor, β = ${ctx.options.beta || 30} µm (default; set it in the editor).`); }
      if (pec && ctx.options.pecModel !== false) {
        const beta = (log && log.chain && log.chain.pec && log.chain.pec.beta) || pec.beta || ctx.options.beta || 30;
        if (pec.inferred) pecInferred = true;
        const eta = (log && log.chain && log.chain.pec && log.chain.pec.eta) || pec.eta || ctx.options.eta || 0.6;
        const key = `${c.gdsFile}|${c.cell}|${(c.layerKeys || []).join(',')}|${beta}|${eta}`;
        let pm = ctx.pecCache.get(key);
        if (!pm) {
          const ras = rasterizeDensity(c.lib, c.cell, c.layerKeys ? new Set(c.layerKeys) : null, c.stats.bboxDb, Math.max(1, beta / 5), [{ dx: 0, dy: 0, factor: 1 }]);
          pm = pecModel(ras, beta, eta); pm.raster = ras; pm.beta = beta; pm.eta = eta;
          // area histogram of the factor in 1 % bins
          const h = new Map(); for (let i = 0; i < pm.total.length; i++) if (pm.total[i] > 0) { const b = Math.round(pm.factorGrid[i] * 100) / 100; h.set(b, (h.get(b) || 0) + pm.total[i]); }
          pm.hist = h; ctx.pecCache.set(key, pm);
        }
        pecInfo = pm; usedPec = true;
        const tot = [...pm.hist.values()].reduce((a, b) => a + b, 0);
        for (const cp of c.copies) for (const [f, a] of pm.hist) items.push({ factor: f * cp.factor, weight: c.stats.areaUm2 * a / tot });
      } else for (const cp of c.copies) items.push({ factor: cp.factor, weight: c.stats.areaUm2 });
    }
    const unknownCopies = gds.comps.some(c => c.copiesUnknownDose);
    if (unknownCopies) warn.push(`${basename(v30Name)}: the log shows a ChipPlace dose series but per-copy doses are only in the BEAMER flow — load the .ftxt for exact doses.`);
    dist = items; doseSource = usedPec ? (pecInferred ? 'PEC model, PEC inferred from MODULAT (estimate)' : 'PEC density model (estimate)') : (gds.comps.some(c => c.copies.some(cp => cp.factor !== 1)) ? 'ChipPlace dose series (exact)' : 'single dose');
    if (unknownCopies) doseSource = 'unknown (copies without dose)';
  }
  // map onto machine ranks
  let meanFactor = 1, factorMin = 1, factorMax = 1, ranks = null, exactness = 'exact';
  if (rankFactors.length > 1 || (rankFactors.length === 1 && rankFactors[0] !== 1)) {
    factorMin = Math.min(...rankFactors); factorMax = Math.max(...rankFactors);
    if (dist && !/unknown/.test(doseSource)) {
      ranks = snapToRanks(dist, modTbl);
      const W = ranks.reduce((a, r) => a + r.weight, 0) || 1;
      meanFactor = ranks.reduce((a, r) => a + r.weight * r.factor, 0) / W;
      const worst = Math.max(0, ...ranks.map(r => Math.abs(r.factor - r.wanted) / r.wanted));
      if (worst > 0.02) warn.push(`${basename(v30Name)}: a requested dose ×${ranks.find(r => Math.abs(r.factor - r.wanted) / r.wanted === worst).wanted} has no matching rank in ${modName} (nearest ×${ranks.find(r => Math.abs(r.factor - r.wanted) / r.wanted === worst).factor.toFixed(3)}).`);
      exactness = /PEC/.test(doseSource) ? 'model' : 'exact';
    } else {
      const mode = ctx.options.unknownDose || 'max';
      meanFactor = mode === 'min' ? factorMin : mode === 'mean' ? rankFactors.reduce((a, b) => a + b, 0) / rankFactors.length : factorMax;
      doseSource = `assumed ${mode} rank (no GDS dose info)`; exactness = 'bound';
    }
  } else if (dist && dist.some(d => Math.abs(d.factor - 1) > 1e-6) && !/PEC/.test(doseSource || '')) {
    warn.push(`${basename(v30Name)}: GDS/flow requests several doses but ${modName || 'no MODULAT'} has a single rank — machine writes everything at base dose.`);
  } else if (rankFactors.length === 1) { meanFactor = rankFactors[0]; }
  if (dist && rankFactors.length <= 1 && !doseSource) doseSource = 'single dose';
  if (!doseSource) doseSource = rankFactors.length <= 1 ? 'single dose' : doseSource;

  // ---- figures and fields ----
  const figures = gds ? gds.spa : (log && log.features ? log.features * 1.1 : (areaUm2 ? null : null));
  const figuresSource = gds ? 'GDS (subfield-split estimate)' : log && log.features ? 'log features ×1.1' : null;
  let nFields = log && log.nFields && !log.failed ? log.nFields : null, fieldsSource = nFields ? 'BEAMER log' : null;
  const fieldUm = (log && log.fieldSizeUm) || (recipe && recipe.export && recipe.export.fieldSizeUm) || ctx.options.fieldSizeUm || 1000;
  let fieldRaster = null;
  if (gds) {
    // occupancy at field-size grid (each copy), used for the field estimate and the map thumbnail
    const g = fieldUm / 8; const occ = new Set(); fieldRaster = [];
    for (const c of gds.comps) {
      if (!c.stats.bboxDb) continue;
      const ras = rasterizeDensity(c.lib, c.cell, c.layerKeys ? new Set(c.layerKeys) : null, c.stats.bboxDb, g, c.copies, 512);
      fieldRaster.push({ ras, comp: c });
      ras.grids.forEach(grid => { for (let j = 0; j < ras.ny; j++) for (let i = 0; i < ras.nx; i++) if (grid[j * ras.nx + i] > 0) occ.add(`${Math.floor((ras.x0 + (i + 0.5) * ras.g) / fieldUm)},${Math.floor((ras.y0 + (j + 0.5) * ras.g) / fieldUm)}`); });
    }
    if (!nFields) { nFields = occ.size; fieldsSource = `GDS occupancy (${fieldUm} µm grid)`; }
  }
  if (!nFields && areaUm2) { nFields = 1; fieldsSource = 'assumed 1'; }

  const res = { v30File: basename(v30Name), modName, recipe, v30, log, gds, areaUm2, areaSource, areaCheck, dist, ranks, meanFactor, factorMin, factorMax, doseSource, exactness,
    pecInfo, figures, figuresSource, nFields, fieldsSource, fieldUm, fieldRaster, notes, warn };
  ctx.patternCache.set(cacheKey, res);
  return res;
}

/** Full job: per SDF sequence → patterns → time breakdown. */
function computeJob(ctx) {
  const M = Object.assign({}, TIME_MODEL, ctx.timeModel || {});
  const out = { sequences: [], warnings: [], totalS: 0 };
  let prevCal = null;
  for (const seq of ctx.sdf.sequences) {
    const jdf = ctx.jdfs.get(stem(seq.jdfFile));
    const S = { seq, jdf, patterns: [], warnings: [] };
    out.sequences.push(S);
    if (!jdf) { S.warnings.push(`JDF '${seq.jdfFile}' not loaded — sequence skipped.`); continue; }
    const layer = jdf.layers[seq.jdfLayer] || Object.values(jdf.layers)[0] || { patterns: {} };
    if (!jdf.layers[seq.jdfLayer]) S.warnings.push(`JDF layer ${seq.jdfLayer} not found; using the first layer.`);
    const dose = seq.doseUCcm2, pitch = seq.pitchNm;
    let stdcur = layer.stdcurNA;
    if (!stdcur) { stdcur = seq.beamCurrentNA * M.stdcurOverCalprm; S.warnings.push(`STDCUR missing in JDF — using CALPRM ${seq.beamCurrentNA} nA × ${M.stdcurOverCalprm}.`); }
    if (!(dose > 0 && pitch > 0 && stdcur > 0)) { S.warnings.push('Dose, pitch or current missing — sequence skipped.'); continue; }
    const tShotNs = dose * pitch * pitch / (stdcur * 100);
    S.tShotNs = tShotNs; S.stdcurNA = stdcur; S.path = jdf.path || 'DRF5M';
    let exposure = 0, figT = 0, moves = 0, minFactor = Infinity;
    for (const pi of Object.keys(layer.patterns).map(Number).sort((a, b) => a - b)) {
      const v30Name = layer.patterns[pi].v30File;
      // group placements by modulation table
      const groups = new Map();
      for (const a of jdf.arrays) for (const as of a.assignments) if (as.patternIndex === pi) {
        const g = groups.get(as.modulation) || []; for (const p of as.positionsUm) g.push(p); groups.set(as.modulation, g);
      }
      if (!groups.size) { S.warnings.push(`P(${pi}) ${v30Name} defined but never placed.`); continue; }
      for (const [modName, positions] of groups) {
        const A = analysePattern(v30Name, modName, jdf, ctx);
        const n = positions.length;
        const row = { pi, v30File: v30Name, modName, positions, n, A };
        if (A.areaUm2 == null) { S.warnings.push(`P(${pi}) ${v30Name}: no area (load the v30, its BEAMER log, or the GDS).`); row.missing = true; S.patterns.push(row); continue; }
        row.shots = A.areaUm2 * 1e6 / (pitch * pitch);
        row.expPerInstS = row.shots * tShotNs * 1e-9 * A.meanFactor;
        row.figPerInstS = (A.figures || 0) * M.figureOverheadS;
        row.expS = n * (row.expPerInstS + row.figPerInstS);
        row.moves = n * (A.nFields || 0);
        row.boundsS = [n * (row.shots * tShotNs * 1e-9 * A.factorMin + row.figPerInstS), n * (row.shots * tShotNs * 1e-9 * A.factorMax + row.figPerInstS)];
        exposure += n * row.expPerInstS; figT += n * row.figPerInstS; moves += row.moves;
        minFactor = Math.min(minFactor, A.ranks ? Math.min(...A.ranks.map(r => r.factor)) : A.meanFactor);
        for (const w of A.warn) if (!S.warnings.includes(w)) S.warnings.push(w);
        S.patterns.push(row);
      }
    }
    S.shotOk = tShotNs * (isFinite(minFactor) ? Math.min(1, minFactor) : 1) >= M.minShotNs;
    if (!S.shotOk) S.warnings.push(`Shot time ${(tShotNs * Math.min(1, minFactor)).toFixed(2)} ns < ${M.minShotNs} ns at the lowest rank — the exposure will fail. Raise current or lower the dose.`);
    const stage = moves > 0 ? moves * M.stageMoveS + M.stageLayerS : 0;
    const initial = M.initialCurrntS + (seq.ffocus ? M.initialHeimapS : 0);
    const work = exposure + figT + stage;
    const p = S.path.toUpperCase(); let cyclic, cyclicNote;
    if (p === 'FT01') { cyclic = moves * M.ft01PerFieldS; cyclicNote = `FT01: ${moves} fields × ${M.ft01PerFieldS} s (not CSV-verified)`; }
    else { const nc = Math.floor(work / M.cyclicPeriodS) + 1; cyclic = nc * M.cyclicCycleS; cyclicNote = `${S.path}: ${nc} × ${M.cyclicCycleS} s`; if (!/^(DRF5M|DTU5M)$/.test(p)) S.warnings.push(`PATH '${S.path}' not characterised — using the DRF5M cyclic model.`); }
    const pre = M.cassettePreS + (prevCal && prevCal !== seq.calprm ? M.currentChangeS : 0);
    const transport = (ctx.transportS && ctx.transportS[seq.seqNum - 1]) || 0;
    prevCal = seq.calprm;
    S.t = { exposure, figures: figT, stage, moves, initial, cyclic, cyclicNote, pre, transport, data: M.dataTransferS, end: M.layerEndS };
    S.t.total = exposure + figT + stage + initial + cyclic + pre + transport + M.dataTransferS + M.layerEndS;
    S.bounds = [S.patterns.reduce((a, r) => a + (r.boundsS ? r.boundsS[0] : 0), 0), S.patterns.reduce((a, r) => a + (r.boundsS ? r.boundsS[1] : 0), 0)];
    out.totalS += S.t.total;
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { parseMgn, pecFromModulat, TIME_MODEL, parseSDF, parseJDF, modFactors, readV30, buildLogIndex, lookupLog, logChainBefore, parseFtxt, resolveFlow, parseLayerSet, parseWrtestCSV, rasterizeDensity, pecModel, snapToRanks, gaussBlur, stem, basename, fmtHMS, hms };