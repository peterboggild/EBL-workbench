// Writes a flat GDS of N × N copies of a layout (a stand-in for a large CleWin export).
//   node test/make-big-gds.mjs <in.gds> <N> <out.gds>
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { writeGds } from '../src/core/gds/write.js';
const [src, n, out] = process.argv.slice(2), N = +n || 4;
const base = readGds(fs.readFileSync(src), { merge: false }).library, sh = base.cells[base.top].shapes;
let x1 = Infinity, x2 = -Infinity; for (const s of sh) { x1 = Math.min(x1, s.cx); x2 = Math.max(x2, s.cx); }
const pitch = Math.ceil((x2 - x1) * 1.1 / 1000) * 1000 + 50000;
const big = { ...base, cells: { [base.top]: { name: base.top, shapes: [], refs: [] } } };
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const s of sh) big.cells[base.top].shapes.push({ ...s, id: `${s.id}_${i}_${j}`, cx: s.cx + i * pitch, cy: s.cy + j * pitch });
const bytes = writeGds(big).bytes;
fs.writeFileSync(out, bytes);
console.log(`${(sh.length * N * N).toLocaleString()} shapes, ${(bytes.length / 1e6).toFixed(1)} MB → ${out}`);
