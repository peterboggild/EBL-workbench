// Minimal test helpers for the gate scripts. No dependencies.

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SIMS_DIR = path.resolve(SRC_ROOT, '..');           // project root: the built EBL Workbench.html
export const REF_DIR = path.join(SIMS_DIR, 'reference');         // copies of the original sims the gates compare against

// The page a browser gate loads: the built HTML, or EBW_URL (e.g. the DSW plugin's page,
// http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html) so the same gates check both.
export const pageUrl = (query = '') =>
  (process.env.EBW_URL || pathToFileURL(path.join(SIMS_DIR, 'EBL Workbench.html')).href) + query;

let failures = 0, passes = 0;
const results = [];

export function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  if (ok) passes++; else failures++;
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  return ok;
}

export const relErr = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

export function section(title) { console.log(`\n${title}`); }

export function summary(gate) {
  console.log(`\n${gate}: ${passes} passed, ${failures} failed — ${failures ? 'NOT CLEAR' : 'ALL CLEAR'}`);
  return failures;
}

// Pull named top-level functions (and extra literal statements) out of a sim's HTML so a gate
// can run the sim's own code against the core. Brace matching skips strings and comments.
export function extractFromHtml(htmlFile, functionNames, extraStatements = []) {
  const html = readFileSync(path.join(REF_DIR, htmlFile), 'utf8');
  const parts = [...extraStatements];
  for (const name of functionNames) {
    const start = html.search(new RegExp(`function\\s+${name}\\s*\\(`));
    if (start < 0) throw new Error(`${name} not found in ${htmlFile}`);
    let i = html.indexOf('{', start), depth = 0, mode = null;
    for (; i < html.length; i++) {
      const c = html[i], n = html[i + 1];
      if (mode === 'line') { if (c === '\n') mode = null; continue; }
      if (mode === 'block') { if (c === '*' && n === '/') { mode = null; i++; } continue; }
      if (mode) { if (c === '\\') { i++; continue; } if (c === mode) mode = null; continue; }
      if (c === '/' && n === '/') { mode = 'line'; continue; }
      if (c === '/' && n === '*') { mode = 'block'; continue; }
      if (c === '"' || c === "'" || c === '`') { mode = c; continue; }
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
    }
    parts.push(html.slice(start, i + 1));
  }
  const exportsList = functionNames.join(', ');
  // eslint-disable-next-line no-new-func
  return new Function(`"use strict";\n${parts.join('\n')}\nreturn { ${exportsList} };`)();
}
