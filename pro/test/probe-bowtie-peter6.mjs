import fs from 'fs';
import { projectFromJSON } from '../src/core/project.js';
import { createEngine } from '../src/core/exposure/engine.js';
const P = projectFromJSON(fs.readFileSync('C:/Users/pbog/Dropbox/PC (3)/Downloads/BOWTIE TEST2.ebw.json', 'utf8'));
const e = createEngine(P);
const pts = [[75700, -117250], [75900, -117260], [76300, -117300], [77700, -117300], [76700, -117330], [76850, -117340]];
const roi = { x1: 74000, y1: -119000, x2: 80000, y2: -115000 };
const sp = e.prepare(roi);
console.log('sr integral', sp.split.sr.integral, 'terms', JSON.stringify(sp.split.sr.terms || '').slice(0, 300), 'exactTerms', sp.split.exactTerms);
console.log('lr terms', JSON.stringify(sp.split.lr.terms).slice(0, 300));
const sr = e.doseAt(pts, 'shortrange', roi), all = e.doseAt(pts), lrOnly = all.map((v, i) => v - sr[i]);
pts.forEach((p, i) => console.log(p, 'SR/(100*srN)', (sr[i] / 100 / sp.split.sr.integral).toFixed(4), 'total', all[i].toFixed(2), 'LR', lrOnly[i].toFixed(2)));
// the same for a huge pad: the interior SR fraction must be 1
const big = { ...P, library: JSON.parse(JSON.stringify(P.library)) };
const T = big.library.cells[big.library.top]; T.shapes = [{ id: 'b', kind: 'rect', layer: '0/0', cx: 0, cy: 0, rot: 0, hw: 5000, hh: 5000, dose: 100 }]; T.refs = [];
const eb = createEngine(big); const spb = eb.prepare({ x1: -6000, y1: -6000, x2: 6000, y2: 6000 });
const s0 = eb.doseAt([[0, 0]], 'shortrange', { x1: -6000, y1: -6000, x2: 6000, y2: 6000 })[0], a0 = eb.doseAt([[0, 0]])[0];
console.log('10 um pad centre: SR/(100 srN)', (s0 / 100 / spb.split.sr.integral).toFixed(4), 'total', a0.toFixed(2));
