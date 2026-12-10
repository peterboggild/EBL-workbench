// Writes the example projects that are generated from code (src/core/examples/) into ../projects/.
//   node tools/make-examples.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { squidProject, correctSquid } from '../src/core/examples/squid.js';
import { projectToJSON, validateLibrary } from '../src/core/project.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', '..', 'projects');
const psfFile = path.join(here, '..', 'src', 'core', 'examples', 'squid-psf.json');
const psf = fs.existsSync(psfFile) ? JSON.parse(fs.readFileSync(psfFile, 'utf8')) : null;
const p = squidProject({ psf });
validateLibrary(p.library);
const t0 = Date.now();
const pec = psf ? correctSquid(p) : null;
if (pec) console.log(`proximity correction (${((Date.now() - t0) / 1000).toFixed(1)} s):`, JSON.stringify(pec));
else console.log('no squid-psf.json: run node test/run-squid-mc.mjs first; written without correction');
const file = path.join(out, 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
fs.writeFileSync(file, projectToJSON(p));
console.log(`${file}  (${(fs.statSync(file).size / 1024).toFixed(0)} kB, ${Object.keys(p.library.cells).length} cells, ${p.fab.flows.length} flows)`);
