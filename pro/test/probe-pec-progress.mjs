// Progress probe for the fractured correction (2026-10-02): records every progress message and
// prints, per stage, the share of the run's wall time it took, plus how far the reported overall
// fraction strays from "time elapsed / total time" — the honesty of the bar.
//   node test/probe-pec-progress.mjs <file.gds> [cornerFrac]
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { fractureCorrect, PROGRESS_WEIGHTS } from '../src/core/pec/fractured.js';
import { defaultPsfSettings } from '../src/core/project.js';

const [file, cf] = process.argv.slice(2);
const psf = { ...defaultPsfSettings(), mode: 'manual', model: 'triple', alpha: 1.98287, beta: 1625.92, eta: 0.795357, gamma: 1619.7, nu: 0.197651 };
const library = readGds(fs.readFileSync(file), { nominalDose: 100 }).library;
const msgs = [];
const t0 = Date.now();
fractureCorrect({ library, psf }, cf ? { cornerFrac: +cf } : {}, (p) => msgs.push({ t: Date.now() - t0, ...p }));
const T = Date.now() - t0;
const first = {}, last = {};
for (const m of msgs) if (m.frac != null) { first[m.stage] ??= m.t; last[m.stage] = m.t; }
const stages = Object.keys(PROGRESS_WEIGHTS);
console.log(`total ${(T / 1000).toFixed(1)} s, ${msgs.length} messages`);
let prev = 0;
for (const s of stages) {
  const end = s === stages.at(-1) ? T : (first[stages[stages.indexOf(s) + 1]] ?? last[s] ?? prev);
  console.log(`  ${s.padEnd(8)} measured ${(100 * (end - prev) / T).toFixed(1).padStart(5)} %   weight ${(100 * PROGRESS_WEIGHTS[s]).toFixed(0).padStart(3)} %`);
  prev = end;
}
let worst = 0, mono = true, lastF = 0;
for (const m of msgs) if (m.frac != null) { worst = Math.max(worst, Math.abs(m.frac - m.t / T)); if (m.frac < lastF) mono = false; lastF = m.frac; }
const gaps = []; for (let i = 1; i < msgs.length; i++) gaps.push(msgs[i].t - msgs[i - 1].t);
console.log(`bar vs time: worst gap ${(100 * worst).toFixed(1)} points; monotonic ${mono}; final ${lastF.toFixed(3)}; longest silence ${Math.max(...gaps)} ms`);
