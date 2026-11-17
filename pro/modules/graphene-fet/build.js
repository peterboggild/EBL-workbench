// One build, two homes for the same code:
//   ../../../../Graphene FET/Graphene FET.html         the stand-alone page (src/standalone.js, runs offline)
//   ../../../../Graphene FET/graphene-fet.ebw-module.js the EBL Workbench module (module.js) as one file, to load
//                                                       in the Workbench (Settings → Modules, or Pro's modules folder)
//   ../../../dist/modules/graphene-fet.ebw-module.js     the same module file, beside the Workbench's others
// The Workbench builds it in as well (source/modules.json): rebuild the Workbench for that copy.
//
// esbuild from %LOCALAPPDATA%\ulam-build\node_modules (shared with EBL Workbench).
//   node build.js [--dev]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODULES = [path.join(here, 'node_modules'), path.join(process.env.LOCALAPPDATA || '', 'ulam-build', 'node_modules')].filter((p) => fs.existsSync(p));
if (!MODULES.length) { console.error('no node_modules: mkdir %LOCALAPPDATA%\\ulam-build && cd /d %LOCALAPPDATA%\\ulam-build && npm install esbuild@0.24.0'); process.exit(1); }
const esbuild = createRequire(path.join(MODULES[0], 'noop.js'))('esbuild');
const minify = !process.argv.includes('--dev');
const STAMP = new Date().toISOString().slice(0, 16).replace('T', ' ');
const APP_DIR = path.resolve(here, '..', '..', '..', '..', 'Graphene FET');
const fwd = (p) => p.split(path.sep).join('/');
const common = { bundle: true, format: 'iife', minify, target: ['es2020'], legalComments: 'none', nodePaths: MODULES, write: false, logLevel: 'warning', loader: { '.json': 'json' }, define: { __BUILD_DATE__: JSON.stringify(STAMP) } };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log('wrote', file, (text.length / 1024).toFixed(0) + ' KB'); };

// the stand-alone page
const page = esbuild.buildSync({ ...common, entryPoints: [path.join(here, 'src', 'standalone.js')] });
const js = page.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = fs.readFileSync(path.join(here, 'template.html'), 'utf8');
write(path.join(APP_DIR, 'Graphene FET.html'), tpl.replace('<!--BUNDLE-->', () => '<script>\n' + js + '\n</script>'));

// the module file: one IIFE that registers itself with the Workbench it is loaded into
const plug = esbuild.buildSync({
  ...common,
  stdin: { contents: `import def from ${JSON.stringify(fwd(path.join(here, 'module.js')))};\n(globalThis.EBLWorkbench ? (globalThis.EBLWorkbench.registerModule || globalThis.EBLWorkbench.registerPlugin)(def) : (globalThis.EBLWorkbenchModules = globalThis.EBLWorkbenchModules || []).push(def));`, resolveDir: here, loader: 'js' },
  banner: { js: `/* EBL Workbench module graphene-fet (Graphene FET device, transport lab) — built ${STAMP}. Load it in EBL Workbench: Settings → Modules → Load module file…, or (Pro) put it in the modules folder. */` },
});
const ptext = plug.outputFiles[0].text;
write(path.join(APP_DIR, 'graphene-fet.ebw-module.js'), ptext);
write(path.resolve(here, '..', '..', '..', 'dist', 'modules', 'graphene-fet.ebw-module.js'), ptext);
