// A bowtie like Peter's (two ~1.3 µm triangles, tips 100 nm apart): writing dose of edges vs interior,
// convergence, and the delivered dose along the axis, with the default fragments and with finer ones.
import { makeLibrary } from '../src/core/geom/library.js';
import { makePoly } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { demoProject } from '../src/core/project.js';
const lib = makeLibrary(), T = lib.cells.TOP.shapes;
T.push(makePoly([[-1350, -380], [-50, 0], [-1350, 380]], 100));
T.push(makePoly([[1350, -380], [50, 0], [1350, 380]], 100));
const P = { library: lib, psf: process.env.MID ? { mode: 'manual', model: 'triple', alpha: 8, beta: 31200, eta: 0.7, gamma: +process.env.MID, nu: +(process.env.NU || 0.5) } : demoProject().psf };
const region = { x1: -2000, y1: -1100, x2: 2000, y2: 1100 };
const line = Array.from({ length: 28 }, (_, k) => [-1300 + k * 100, 0]);
const run = (name, opts) => {
  const r = fractureCorrect(P, { fit: 'contour', region, ...opts });
  const s = r.stats, d = createEngine({ library: r.library, psf: P.psf }).doseAt(line);
  const byKind = {}; for (const c of r.controls) (byKind[c.kind] = byKind[c.kind] || []).push(c.write);
  const rng = (a) => a ? `${Math.min(...a).toFixed(0)}–${Math.max(...a).toFixed(0)}` : '-';
  console.log(`\n${name}: ${s.fragments} fragments ${JSON.stringify(s.kinds)}, ${s.converged ? 'converged' : 'NOT converged'} in ${s.iterations}, outline rms ${(100 * s.outlineRms).toFixed(1)} % worst ${(100 * s.outlineWorst).toFixed(1)} %, capped ${s.capped}`);
  console.log(`   writing dose: edge ${rng(byKind.edge)}, corner ${rng(byKind.corner)}, interior ${rng(byKind.interior)}, end ${rng(byKind.end)}`);
  console.log('   delivered along the axis (x = -1.3 … 1.4 µm):', Array.from(d).map((v) => v.toFixed(0)).join(' '));
};
const d0 = createEngine(P).doseAt(line);
console.log('uncorrected along the axis:', Array.from(d0).map((v) => v.toFixed(0)).join(' '));
run('defaults (segment 500 nm, interior tile β/8)', {});
run('finer (segment 150 nm, corner 60 nm, interior tile 0.2 µm)', { segLen: 150, cornerLen: 60, tile: 200 });
run('finer + Control points, square corners', { segLen: 150, cornerLen: 60, tile: 200, fit: 'control', corners: 'square' });
run('long range only (the panel default)', { range: 'long' });
run('finer + Control points, natural corners, level 0.5', { segLen: 150, cornerLen: 60, tile: 200, fit: 'control', corners: 'natural' });
