// Writes the built-in resist library as a pack, for the shared repository (resist-library/library/
// builtin.json — a read-only copy, for reference and review). Run after changing core/resists/builtin.js:
//   node tools/export-resist-library.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILTIN_RESISTS } from '../src/core/resists/builtin.js';
import { makePack } from '../src/core/resists/model.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '..', '..', 'resist-library', 'library', 'builtin.json');
mkdirSync(path.dirname(out), { recursive: true });
const pack = makePack({ author: 'EBL Workbench (built-in library, curated)', lab: 'DTU', resists: BUILTIN_RESISTS, note: 'Read-only copy of the Workbench\'s built-in library. Do not edit: propose changes as new datasets in packs/, or to the curator.' });
writeFileSync(out, JSON.stringify(pack, null, 1));
console.log(`wrote ${out}: ${BUILTIN_RESISTS.length} resists, ${BUILTIN_RESISTS.reduce((n, r) => n + r.datasets.length, 0)} datasets`);
