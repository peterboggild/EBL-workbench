// Builds the KOH methods prototype into one self-contained HTML file (esbuild from the shared
// node_modules outside Dropbox, as build.js).   node tools/koh-proto/build.mjs [out.html]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mods = [path.join(here, '..', '..', 'node_modules'), path.join(process.env.LOCALAPPDATA || '', 'ulam-build', 'node_modules')].filter((p) => fs.existsSync(p));
const esbuild = createRequire(path.join(mods[0], 'noop.js'))('esbuild');
const out = process.argv[2] || path.join(here, '..', '..', '..', 'KOH methods prototype.html');
const r = await esbuild.build({ entryPoints: [path.join(here, 'page.js')], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
fs.writeFileSync(out, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KOH Methods Prototype</title></head><body><script>${js}</script></body></html>`);
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
