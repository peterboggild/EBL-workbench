// Prints a summary of a GDS file: units, structures, element counts per kind and per layer/datatype,
// and any record type the reader would skip.   node test/gds-dump.js file.gds [--records]
import { readFileSync } from 'node:fs';
import { readRecords, RT, RT_NAME } from '../src/core/gds/records.js';

const file = process.argv[2], full = process.argv.includes('--records');
const buf = readFileSync(file);
const cells = [], counts = {}, layers = {}, other = {};
let cur = null, el = null, units = null, libname = '';
for (const r of readRecords(buf)) {
  const n = RT_NAME[r.type] || `0x${r.type.toString(16)}`;
  if (full) console.log(n, JSON.stringify(r.data)?.slice(0, 120));
  switch (r.type) {
    case RT.LIBNAME: libname = r.data; break;
    case RT.UNITS: units = r.data; break;
    case RT.STRNAME: cur = { name: r.data, els: 0, refs: new Set() }; cells.push(cur); break;
    case RT.BOUNDARY: case RT.PATH: case RT.SREF: case RT.AREF: case RT.TEXT: case RT.BOX: case RT.NODE:
      el = { kind: n, layer: null, dt: null }; counts[n] = (counts[n] || 0) + 1; if (cur) cur.els++; break;
    case RT.LAYER: if (el) el.layer = r.data[0]; break;
    case RT.DATATYPE: case RT.BOXTYPE: case RT.TEXTTYPE: if (el) el.dt = r.data[0]; break;
    case RT.SNAME: if (cur) cur.refs.add(r.data); break;
    case RT.PATHTYPE: other['PATHTYPE ' + r.data[0]] = (other['PATHTYPE ' + r.data[0]] || 0) + 1; break;
    case RT.STRANS: if (r.data & 0x8000) other['reflected refs'] = (other['reflected refs'] || 0) + 1; break;
    case RT.ANGLE: other['ANGLE ' + r.data[0]] = (other['ANGLE ' + r.data[0]] || 0) + 1; break;
    case RT.MAG: other['MAG ' + r.data[0]] = (other['MAG ' + r.data[0]] || 0) + 1; break;
    case RT.PROPATTR: other.PROPATTR = (other.PROPATTR || 0) + 1; break;
    case RT.ENDEL: if (el && el.layer != null) { const k = `${el.kind} ${el.layer}/${el.dt}`; layers[k] = (layers[k] || 0) + 1; } el = null; break;
    default: break;
  }
}
const referenced = new Set(cells.flatMap((c) => [...c.refs]));
console.log(`${file}\n  ${(buf.length / 1024).toFixed(1)} KB, library "${libname}", UNITS user ${units?.[0]} db ${units?.[1]} m`);
console.log(`  ${cells.length} structures; top (unreferenced): ${cells.filter((c) => !referenced.has(c.name)).map((c) => c.name).join(', ')}`);
console.log('  elements:', JSON.stringify(counts));
console.log('  by layer/datatype:', JSON.stringify(layers));
if (Object.keys(other).length) console.log('  notes:', JSON.stringify(other));
