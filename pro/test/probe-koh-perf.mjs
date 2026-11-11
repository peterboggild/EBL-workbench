// KOH cost on realistic Fab samples: a 2D cut and a 3D block, 2 nm vertical voxels.
//   node test/probe-koh-perf.mjs
import { createFabEngine } from '../src/core/fab/engine.js';
const steps = (w) => [{ type: 'deposit', params: { material: 'SI3N4', thickness: 20, method: 'directional' } },
  { type: 'spinresist', params: { thickness: 100, type: 'positive', resist: 'PMMA', dose: 500, contrast: 7, D100: 450, darkErosion: 0, sidewall: 90, scum: 0, clearFrac: 0.5, devTime: 60 } },
  { type: 'expose', params: { pattern: 'dots', dose: 900, pitch: 200, duty: 50, lineW: w, dotPitch: 400, dotDiam: 250, dotSlice: 0 } },
  { type: 'develop', params: { targetResist: 'PMMA', developer: 'MIBK_IPA', sidewall: 90, contrast: 7, devTime: 60, darkErosion: 0, clearFrac: 0.5, D100: 450, scum: 0 } },
  { type: 'etch_rie', params: { target: 'SI3N4', depth: 20, selectivity: 10 } }, { type: 'strip', params: {} }];
for (const [label, sub] of [
  ['2D cut 2000 columns x 5 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 5, nmVert: 2, w: 10000, d: 5, wfW: 10000, wfD: 1000, headroom: 150 }],
  ['3D 100 x 100 x 10 nm', { si: 300, ox: 0, poly: 0, met: 0, nmLat: 10, nmVert: 2, w: 1000, d: 1000, wfW: 1500, wfD: 1500, headroom: 150 }],
]) {
  const e = createFabEngine();
  e.replay(sub, steps(250));
  const s = e.state, t0 = Date.now();
  const r = e.run('etch_koh', { conc: 30, temp: 80, time: 10 });
  console.log(`${label}: ${s.W}x${s.H}x${s.D} = ${(s.W * s.H * s.D / 1e6).toFixed(2)} M cells, KOH 10 s at 80 °C: ${((Date.now() - t0) / 1000).toFixed(1)} s`, r.ok);
}
