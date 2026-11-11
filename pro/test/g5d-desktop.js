// Gate G5D — the desktop backend (desktop/server.mjs): the wire format round-trips; a correction run
// there is identical to the same correction in one thread here, shape for shape and dose for dose;
// closing the request cancels the run; and the ordinary page, served by the backend, finds it and
// hands its correction over (the result says backend: desktop), again identical.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { encodeWire, decodeWire } from '../src/core/wire.js';
import { localFracture } from '../src/ui/local.js';
import { packLibrary, unpackCells } from '../src/core/geom/pack.js';
import { fractureCorrect } from '../src/core/pec/fractured.js';
import { readGds } from '../src/core/gds/read.js';
import { demoProject, projectToJSON } from '../src/core/project.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8097, BASE = `http://127.0.0.1:${PORT}`;

section('Wire format');
{
  const o = { a: 1, n: NaN, i: -Infinity, z: -0, s: 'é', u: [1, undefined, null], f: new Float64Array([1.5, -0, NaN]), b: new Uint8Array([7, 8, 9]).subarray(1), deep: { i32: new Int32Array([-5, 6]) } };
  const r = decodeWire(encodeWire(o));
  check('numbers JSON cannot carry come back (NaN, -Infinity, -0)', Number.isNaN(r.n) && r.i === -Infinity && Object.is(r.z, -0));
  check('strings, null and undefined array entries come back', r.s === 'é' && r.u.length === 3 && r.u[1] === undefined && r.u[2] === null);
  check('typed arrays come back with their type and values (a sub-view too)', r.f instanceof Float64Array && r.f[0] === 1.5 && Object.is(r.f[1], -0) && Number.isNaN(r.f[2]) && r.b instanceof Uint8Array && r.b.length === 2 && r.b[0] === 8 && r.deep.i32[0] === -5);
}

const server = spawn(process.execPath, [path.join(here, '..', 'desktop', 'server.mjs'), '--port', String(PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let hello = null;
  for (let k = 0; k < 50 && !hello; k++) { await sleep(200); try { hello = await (await fetch(BASE + '/api/ebw/hello')).json(); } catch { /* not up yet */ } }
  section('The backend');
  check('it answers hello', !!hello && hello.app === 'ebw-desktop', JSON.stringify(hello));
  check('it serves the Workbench page', (await fetch(BASE + '/')).url.endsWith('EBL%20Workbench.html'));
  check('it refuses paths outside its folder', (await fetch(BASE + '/..%2f..%2fCLAUDE.md')).status >= 400);

  section('A correction on the backend = the same correction in one thread');
  const P = demoProject();
  const opts = { fit: 'contour' };
  const sig = (lib) => { const c = []; for (const [n, cell] of Object.entries(lib.cells)) for (const s of cell.shapes) c.push(`${n}|${s.layer}|${s.frag}|${s.writeDose.toPrecision(12)}|${s.doseClass}|${s.pts.length}|${s.cx.toFixed(6)}|${s.cy.toFixed(6)}`); return c; };
  let progress = 0;
  const r = await localFracture({ project: { library: packLibrary(P.library).packed, psf: P.psf }, opts }, () => progress++, undefined, BASE);
  const one = fractureCorrect(P, opts);
  const a = sig(unpackCells(r.library)), b = sig(one.library);
  let diff = 0; for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) diff++;
  check('identical writing data (every shape, its dose and class, in order)', a.length === b.length && diff === 0, `${a.length} vs ${b.length} shapes, ${diff} differ`);
  const clsRel = r.classes.length === one.classes.length ? Math.max(0, ...r.classes.map((v, k) => Math.abs(v - one.classes[k]) / Math.abs(one.classes[k]))) : Infinity;
  console.log('     dose classes: ' + r.classes.length + ' vs ' + one.classes.length + ', largest relative difference ' + clsRel.toExponential(2) + (r.stats.core ? ' (native core: ' + JSON.stringify(r.stats.core) + ')' : ''));
  // with the Pro native core the class values come from C++ pow/exp, which may round the last bit differently from V8:
  // the same classes for every fragment (above), the values equal to 1e-15 (one unit in the last place)
  check('the same dose classes (values to 1e-15)', r.classes.length === one.classes.length && clsRel <= 1e-15, clsRel.toExponential(2));
  check('it reported progress as it went', progress > 0, `${progress} reports`);
  // the backend chooses its helpers per run from the free memory (2 … the most it would use)
  check('the result says where it ran', r.stats.backend === 'desktop' && r.stats.helpers >= 2 && r.stats.helpers <= hello.helpers, `${r.stats.backend}, ${r.stats.helpers} helpers (at most ${hello.helpers})`);

  section('Cancelling');
  const heavy = readGds(fs.readFileSync(path.join(SIMS_DIR, 'test pattern heavy.gds'))).library;
  const ctl = new AbortController();
  let sawProgress = false;
  const run = localFracture({ project: { library: packLibrary(heavy).packed, psf: P.psf }, opts: {} }, () => { if (!sawProgress) { sawProgress = true; ctl.abort(); } }, ctl.signal, BASE).then(() => 'finished', (e) => e.name + ': ' + e.message + ' [aborted ' + ctl.signal.aborted + ']');
  const how = await run;
  let idle = false;
  for (let k = 0; k < 50 && !idle; k++) { await sleep(100); idle = (await (await fetch(BASE + '/api/ebw/hello')).json()).running === 0; }
  for (let k = 0; k < 30 && !/cancelled/.test(log); k++) await sleep(100);   // the server's own line, through its output pipe
  check('aborting the request ends the run on the backend', how !== 'finished' && ctl.signal.aborted && idle && /cancelled/.test(log), `${how}, idle ${idle}`);

  section('The page, served by the backend');
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1600, height: 1250 });
  const ev = (e) => page.eval(e);
  try {
    await page.goto(BASE + '/EBL%20Workbench.html?fresh=1');
    await ev(`__workbench.openText(${JSON.stringify(projectToJSON(P))}, 'g5d.ebw.json')`);
    await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
    await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = 'frac'; e.dispatchEvent(new Event('change')); document.getElementById('exFrFit').value = 'contour'; const s = document.getElementById('exFrScope'); s.value = 'all'; s.dispatchEvent(new Event('change')); })()`);
    await page.clickEl('#exFrRun');
    let done = false;
    for (let k = 0; k < 600 && !done; k++) { await page.sleep(200); done = await ev(`/Done/.test(document.getElementById('exFrStatus').textContent)`); }
    check('the run finishes', done, (await ev(`document.getElementById('exFrStatus').textContent`)).slice(0, 160));
    const pr = JSON.parse(await ev(`JSON.stringify((() => { const r = __workbench.exposureTab.state.frac; const shapes = []; for (const [n, c] of Object.entries(r.library.cells)) for (const s of c.shapes) shapes.push([n, s.layer, s.frag, s.writeDose, s.doseClass, s.pts.length, s.cx, s.cy]); return { shapes, backend: r.stats.backend, params: r.params }; })())`));
    check('the page handed it to the desktop backend', pr.backend === 'desktop', pr.backend);
    const params = { ...pr.params }; delete params.beta; delete params.ctxDist; delete params.desktop; delete params.maxPoints;
    const one2 = fractureCorrect(P, params);
    const c = pr.shapes.map(([n, l, f, w, cl, np, x, y]) => `${n}|${l}|${f}|${w.toPrecision(12)}|${cl}|${np}|${x.toFixed(6)}|${y.toFixed(6)}`), d = sig(one2.library);
    let diff2 = 0; for (let k = 0; k < Math.max(c.length, d.length); k++) if (c[k] !== d[k]) diff2++;
    check('identical to the one-thread run', c.length === d.length && diff2 === 0, `${c.length} vs ${d.length} shapes, ${diff2} differ`);
    check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300) + ' ' + (log.match(/404 .*/g) || []).join(', '));
  } finally { await page.close(); }
} finally {
  server.kill();
  server.stdout?.destroy(); server.stderr?.destroy();          // a child of the server may hold the pipes open
}
process.exitCode = summary('G5D desktop backend') ? 1 : 0;
