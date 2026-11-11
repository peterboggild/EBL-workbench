// ChipV11 whole chip through the Pro backend (as the page sends it): time, stages, what ran on the core
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { localFracture } from '../src/ui/local.js';
import { packLibrary } from '../src/core/geom/pack.js';
import { readGds } from '../src/core/gds/read.js';
import { findExactDuplicates } from '../src/core/gds/dedupe.js';
import { demoProject } from '../src/core/project.js';
const fit = process.argv[2] || 'control';
const PORT = 8094, BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, ['desktop/server.mjs', '--port', String(PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', (d) => process.stdout.write('   [server] ' + d));
await new Promise((r) => setTimeout(r, 2500));
try {
  const lib = readGds(fs.readFileSync('../ChipV11 2.gds')).library;
  findExactDuplicates(lib).remove();                       // as the import dialog's Proceed
  const t0 = Date.now(); let last = '', stages = [];
  const r = await localFracture({ project: { library: packLibrary(lib).packed, psf: demoProject().psf }, opts: { fit, desktop: true } },
    (p) => { if (p.stage !== last) { last = p.stage; stages.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${p.stage}`); } }, undefined, BASE);
  const s = r.stats;
  console.log(stages.join(' | '));
  console.log(`${fit}: ${((Date.now() - t0) / 1000).toFixed(0)} s, ${s.fragments.toLocaleString()} fragments, ${s.iterations} iterations, converged ${s.converged}, maxErr ${(100 * s.maxErr).toFixed(2)} %, held ${JSON.stringify(s.held)}`);
  console.log('core:', JSON.stringify(s.core), 'backend:', s.backend);
} finally { server.kill(); }
