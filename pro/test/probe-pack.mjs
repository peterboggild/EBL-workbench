// packLibrary/unpackLibrary: round trip exact (every property of every shape, absent stays absent),
// and its cost against a plain structured clone.
//   node test/probe-pack.mjs "<file.gds>"
import fs from 'node:fs';
import { readGds } from '../src/core/gds/read.js';
import { demoProject } from '../src/core/project.js';
import { packLibrary, unpackLibrary } from '../src/core/geom/pack.js';
const same = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Object.is(a, b);
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => same(a[k], b[k]));
};
for (const [name, lib] of [['demo', demoProject().library], ['gds', readGds(fs.readFileSync(process.argv[2])).library]]) {
  let t = performance.now(); structuredClone(lib); const tClone = performance.now() - t;
  t = performance.now(); const { packed, transfer } = packLibrary(lib); const tPack = performance.now() - t;
  t = performance.now(); const moved = structuredClone(packed, { transfer }); const tSend = performance.now() - t;
  t = performance.now(); const back = unpackLibrary(moved); const tUnpack = performance.now() - t;
  console.log(`${name}: round trip ${same(lib, back) ? 'EXACT' : 'DIFFERENT'} · clone ${tClone.toFixed(0)} ms vs pack ${tPack.toFixed(0)} + send ${tSend.toFixed(0)} ms (main thread), unpack ${tUnpack.toFixed(0)} ms (worker)`);
}
