// Does the fast short-range path change the correction itself? Same layout, Monte Carlo PSF, the
// correction solved with the fast path on and off; both results evaluated with the quadrature engine.
import fs from 'node:fs';
import path from 'node:path';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { SR_OPTIONS } from '../src/core/exposure/shortrange.js';
import { readGds } from '../src/core/gds/read.js';
import { SIMS_DIR } from './lib.js';

const psf = JSON.parse(fs.readFileSync(path.join(process.env.TEMP || '.', 'ebw-mcpsf.json'), 'utf8'));
const um = (v) => v * 1000;
const heavy = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
const Ls = heavy.cells[heavy.top].shapes.filter((q) => q.kind === 'poly' && q.pts.length === 7);
const L0 = Ls[Math.floor(Ls.length / 2)];
const lib = makeLibrary(); const top = lib.cells.TOP;
for (const q of heavy.cells[heavy.top].shapes) if (Math.abs(q.cx - L0.cx) < 2500 && Math.abs(q.cy - L0.cy) < 2500) top.shapes.push(q);
console.log('cropped', top.shapes.length, 'shapes around the L at', L0.cx, L0.cy, 'L vertices', L0.pts.length);
const Lys = L0.pts.map((p) => p[1] + L0.cy), Lxs = L0.pts.map((p) => p[0] + L0.cx), yc0 = Math.max(...Lys) - 50, xa = Math.min(...Lxs) - 1200;
const P = { library: lib, psf };
const cut = []; for (let x = xa; x <= xa + 2800; x += 2) cut.push([x, yc0]);
const pad = cut.slice(0, 10);
const evalExact = (library) => { SR_OPTIONS.rectClosedForm = false; const e = createEngine({ library, psf }); const a = e.doseAt(cut), b = e.doseAt(pad); SR_OPTIONS.rectClosedForm = true; return [a, b]; };
for (const fit of ['control', 'contour']) {
  const res = {};
  for (const fast of [false, true]) {
    SR_OPTIONS.rectClosedForm = fast;
    const t0 = Date.now(); const r = fractureCorrect(P, { fit }); const s = (Date.now() - t0) / 1000;
    SR_OPTIONS.rectClosedForm = true;
    res[fast] = { r, s, d: evalExact(r.library) };
  }
  const diff = (a, b) => { let m = 0, at = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > m) { m = e; at = i; } } return [m, at]; };
  const [mg, ig] = diff(res[false].d[0], res[true].d[0]), [mp, ip] = diff(res[false].d[1], res[true].d[1]);
  console.log(`${fit}: quadrature-solved ${res[false].s.toFixed(1)} s, fast-solved ${res[true].s.toFixed(1)} s; delivered (exact evaluation) differs by up to ${mg.toFixed(2)} % of target on the grating (x=${((cut[ig][0] - xa) / 1000).toFixed(3)} um), ${mp.toFixed(2)} % on the pad edge`);
  const wd = (r) => { let m = 0; for (const c of r.controls) m = Math.max(m, Math.abs(c.write / c.base - 1)); return m; };
  const doses = (r) => r.library.cells[r.library.top].shapes.map((s) => s.writeDose);
  const a = doses(res[false].r), b = doses(res[true].r); let dd = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) dd = Math.max(dd, Math.abs(a[i] / b[i] - 1));
  console.log(`   fragment writing doses differ by up to ${(100 * dd).toFixed(2)} %; iterations ${res[false].r.stats.iterations} / ${res[true].r.stats.iterations}`);
}
