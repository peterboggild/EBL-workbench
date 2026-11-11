// Run all gate scripts in order: node test/run.js [g0 g1 ...]
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
// gN-*: the page and the core code; gpN-*: Pro (the backend and its native core)
const gates = readdirSync(dir).filter((f) => /^gp?\d+[a-z]?-.*\.js$/.test(f)).sort()
  .filter((f) => !only.length || only.some((g) => f.startsWith(g + '-')));

let failed = 0;
for (const g of gates) {
  const r = spawnSync(process.execPath, [path.join(dir, g)], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
console.log(`\n${gates.length - failed}/${gates.length} gate scripts clear`);
process.exitCode = failed ? 1 : 0;
