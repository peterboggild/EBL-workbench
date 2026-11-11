import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { createEngine } from '../src/core/exposure/engine.js';
const P = projectFromJSON(fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST.ebw.json', 'utf8'));
const region = { x1: 74900, y1: -118200, x2: 78600, y2: -116300 };
const r = fractureCorrect(P, { segLen: 500, cornerLen: 100, cornerFrac: 0.25, corners: 'square', region });
const sh = []; for (const c of Object.values(r.library.cells)) for (const s of c.shapes) if (s.cx > region.x1 && s.cx < region.x2 && s.cy > region.y1 && s.cy < region.y2) sh.push(s);
console.log(Object.keys(sh[0]));
sh.sort((a, b) => a.cx - b.cx);
for (const s of sh) console.log(Math.round(s.cx), Math.round(s.cy), s.fragKind ?? s.frag ?? '', s.writeDose.toFixed(1), (s.pts || []).length);
// profile across the left triangle at x = 75800 (perpendicular to the axis)
const ys = []; for (let y = -117750; y <= -116800; y += 50) ys.push(y);
const e1 = createEngine({ library: r.library, psf: P.psf }), e0 = createEngine(P);
console.log('across x=75800 uncorr:', e0.doseAt(ys.map((y) => [75800, y])).map(Math.round).join(' '));
console.log('across x=75800 corr  :', e1.doseAt(ys.map((y) => [75800, y])).map(Math.round).join(' '));
