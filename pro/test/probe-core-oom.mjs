// the out-of-memory path, end to end: a backend whose core "runs out" in srRows; the page's correction
// must stop with the memory message (and not fall back to JavaScript)
import path from 'node:path';
import { spawn } from 'node:child_process';
import { localFracture } from '../src/ui/local.js';
import { packLibrary } from '../src/core/geom/pack.js';
import { demoProject } from '../src/core/project.js';
const server = spawn(process.execPath, ['desktop/server.mjs', '--port', '8093', '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, EBW_CORE_FAIL_OOM: 'srRows' } });
let log = ''; server.stdout.on('data', (d) => { log += d; });
await new Promise((r) => setTimeout(r, 2500));
try {
  const P = demoProject();
  await localFracture({ project: { library: packLibrary(P.library).packed, psf: P.psf }, opts: { fit: 'contour', desktop: true } }, null, undefined, 'http://127.0.0.1:8093');
  console.log('UNEXPECTED: the run finished');
} catch (e) { console.log('run stopped with: ' + e.message); }
finally { server.kill(); console.log('server log: ' + log.split('\n').filter((l) => /native core|correction/.test(l)).join(' | ')); }
