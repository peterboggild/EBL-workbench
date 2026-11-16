// Bundles src/ui/main.js with esbuild and inlines it into template.html → one self-contained HTML
// file that runs offline from file:// (DESIGN.md D1).
//
// node_modules are kept OUTSIDE Dropbox, in %LOCALAPPDATA%\ulam-build\node_modules (shared with
// the ulam and salmonella sims: esbuild@0.24.0). A local ebl-workbench-src/node_modules wins.
//
//   node build.js                       → ../EBL Workbench.html
//   node build.js out1.html out2.html   → those files instead
//   --plugins=a,b | --plugins=none      → these built-in plugins instead of plugins.json's list
//   node build.js --plugin <id> [out]   → a stand-alone plugin file (default ../dist/plugins/<id>.ebw-plugin.js)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODULES = [
  path.join(here, 'node_modules'),
  path.join(process.env.LOCALAPPDATA || '', 'ulam-build', 'node_modules'),
].filter((p) => fs.existsSync(p));
if (!MODULES.length) {
  console.error('no node_modules found; run:  mkdir %LOCALAPPDATA%\\ulam-build && cd /d %LOCALAPPDATA%\\ulam-build && npm install esbuild@0.24.0');
  process.exit(1);
}
const require = createRequire(path.join(MODULES[0], 'noop.js'));
const esbuild = require('esbuild');

const minify = !process.argv.includes('--dev');
const argv = process.argv.slice(2);
const pi = argv.indexOf('--plugin');
// ---- plugins (DESIGN §12): the built-in list, bundled through a virtual module 'ebw:builtin-plugins'
const pluginDir = (id) => path.join(here, 'plugins', id);
const fwd = (p) => p.split(path.sep).join('/');
const listArg = argv.find((a) => a.startsWith('--plugins='));
const BUILTIN = listArg ? (listArg.slice(10) === 'none' ? [] : listArg.slice(10).split(',').filter(Boolean)) : JSON.parse(fs.readFileSync(path.join(here, 'plugins.json'), 'utf8')).builtin;
for (const id of BUILTIN) if (!fs.existsSync(path.join(pluginDir(id), 'plugin.js'))) { console.error(`plugin ${id}: no ${path.join(pluginDir(id), 'plugin.js')}`); process.exit(1); }
const builtinPlugins = {
  name: 'ebw-builtin-plugins',
  setup(b) {
    b.onResolve({ filter: /^ebw:builtin-plugins$/ }, () => ({ path: 'builtin-plugins', namespace: 'ebw' }));
    b.onLoad({ filter: /.*/, namespace: 'ebw' }, () => ({
      contents: BUILTIN.map((id, i) => `import p${i} from ${JSON.stringify(fwd(path.join(pluginDir(id), 'plugin.js')))};`).join('\n') + `\nexport default [${BUILTIN.map((_, i) => 'p' + i).join(', ')}];`,
      resolveDir: here, loader: 'js',
    }));
  },
};
if (pi >= 0) {
  // a stand-alone plugin file: one IIFE that registers itself with the Workbench it is loaded into
  const id = argv[pi + 1], out = argv[pi + 2] && !argv[pi + 2].startsWith('--') ? argv[pi + 2] : path.join(here, '..', 'dist', 'plugins', `${id}.ebw-plugin.js`);
  if (!id || !fs.existsSync(path.join(pluginDir(id), 'plugin.js'))) { console.error(`usage: node build.js --plugin <id>  (one of: ${fs.readdirSync(path.join(here, 'plugins')).join(', ')})`); process.exit(1); }
  const r = esbuild.buildSync({
    stdin: { contents: `import def from ${JSON.stringify(fwd(path.join(pluginDir(id), 'plugin.js')))};\n(globalThis.EBLWorkbench ? globalThis.EBLWorkbench.registerPlugin(def) : (globalThis.EBLWorkbenchPlugins = globalThis.EBLWorkbenchPlugins || []).push(def));`, resolveDir: here, loader: 'js' },
    bundle: true, format: 'iife', minify, target: ['es2020'], legalComments: 'none', nodePaths: MODULES, write: false, logLevel: 'warning',
    banner: { js: `/* EBL Workbench plugin ${id} — built ${new Date().toISOString().slice(0, 16).replace('T', ' ')}. Load it in EBL Workbench: Settings → Plugins → Load plugin file…, or (Pro) put it in the plugins folder. */` },
  });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, r.outputFiles[0].text);
  console.log('wrote', path.resolve(out), (r.outputFiles[0].text.length / 1024).toFixed(0) + ' KB');
  process.exit(0);
}
const outs = argv.filter((a) => !a.startsWith('--'));
// --dsw=<path>: the same bundle built for the DSW plugin (native core first, workers as
// fallback; EBL Workbench/DSW-PLUGIN-PLAN.md). Built in the same run, with the same stamp.
const dswOuts = process.argv.slice(2).filter((a) => a.startsWith('--dsw=')).map((a) => a.slice(6));
if (!outs.length && !dswOuts.length) outs.push(path.join(here, '..', 'EBL Workbench.html'));
const STAMP = new Date().toISOString().slice(0, 16).replace('T', ' ');

// The exposure worker is bundled first and handed to the page as a string; the page starts it
// from a Blob URL, which works from file:// as well.
const worker = esbuild.buildSync({
  entryPoints: [path.join(here, 'src/workers/exposure.worker.js')],
  bundle: true, format: 'iife', minify, target: ['es2020'], legalComments: 'none',
  nodePaths: MODULES, write: false, logLevel: 'warning',
});
const mcWorker = esbuild.buildSync({
  entryPoints: [path.join(here, 'src/workers/mc.worker.js')],
  bundle: true, format: 'iife', minify, target: ['es2020'], legalComments: 'none',
  nodePaths: MODULES, write: false, logLevel: 'warning',
});
const tpl = fs.readFileSync(path.join(here, 'template.html'), 'utf8');
async function page(backend) {
  const result = await esbuild.build({
    entryPoints: [path.join(here, 'src/ui/main.js')],
    bundle: true, format: 'iife', minify, target: ['es2020'], legalComments: 'none',
    nodePaths: MODULES, write: false, logLevel: 'warning', plugins: [builtinPlugins],
    define: {
      __BUILD_DATE__: JSON.stringify(STAMP),
      __BACKEND__: JSON.stringify(backend),
      __WORKER_SRC__: JSON.stringify(worker.outputFiles[0].text),
      __MC_WORKER_SRC__: JSON.stringify(mcWorker.outputFiles[0].text),
    },
  });
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  // replacer function: the bundle may contain $` / $' sequences that String.replace would expand
  return tpl.replace('<!--BUNDLE-->', () => '<script>\n' + js + '\n</script>');
}
for (const [list, backend] of [[outs, 'html'], [dswOuts, 'dsw']]) {
  if (!list.length) continue;
  const html = await page(backend);
  for (const o of list) {
    fs.mkdirSync(path.dirname(path.resolve(o)), { recursive: true });
    fs.writeFileSync(o, html);
    console.log('wrote', path.resolve(o), (html.length / 1024).toFixed(0) + ' KB', backend === 'dsw' ? '(DSW)' : '');
  }
}
