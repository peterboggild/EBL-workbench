import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { createEngine } from '../src/core/exposure/engine.js';
const txt = fs.readFileSync(process.argv[2], 'utf8'), j = JSON.parse(txt), P = projectFromJSON(txt);
const W = j.writing; console.log('writing keys', Object.keys(W), 'stats', JSON.stringify(W.stats || W.summary || {}).slice(0, 600));
const lib = W.library;
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const ws = []; for (const c of Object.values(lib.cells)) for (const s of c.shapes) if (s.cx > region.x1 && s.cx < region.x2 && s.cy > region.y1 && s.cy < region.y2) ws.push([s.frag, Math.round(s.writeDose)]);
console.log('fragments in region', ws.length, JSON.stringify(ws));
const { a: A, b: B } = j.session.exposure.line;
const pts = []; for (let k = 0; k <= 400; k++) { const t = k / 400; pts.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]); }
const d = createEngine({ library: lib, psf: P.psf }).doseAt(pts);
const mid = d.slice(60, 240), near = d.slice(240, 300);
console.log(`flat ${Math.round(Math.min(...mid))}-${Math.round(Math.max(...mid))}, max near tips ${Math.round(Math.max(...near))}`);
console.log('every 10th:', d.filter((_, i) => i % 10 === 0).map(Math.round).join(' '));
