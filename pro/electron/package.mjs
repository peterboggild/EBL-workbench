// Builds EBL Workbench Pro as a desktop app for this platform (PLAN-ELECTRON-WASM.md, stage E2), from the Pro
// folder the release workflow assembles (tools/assemble.mjs): the page, the tutorial videos, the modules folder, the
// backend (app/desktop, app/src) and the native core go into the app's resources/ebw; Electron is the app and runs
// the backend on its own Node, so the folder's bundled Node is left out.
//   node electron/package.mjs --stage "<dir>/EBL Workbench Pro" --version 1.11.0 --out dist-app
// Windows: an installer (per user, no admin) and a zip of the app folder; macOS: a dmg (ad-hoc signed, so Apple
// Silicon starts it; not notarised); Linux: an AppImage. electron-builder from %LOCALAPPDATA%\ebl-workbench-electron
// (EBW_BUILDER_MODULES: another node_modules folder, e.g. in CI).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const STAGE = arg('--stage') && path.resolve(arg('--stage'));
const VERSION = arg('--version', '0.0.0').replace(/^pro-v/, '').replace(/^(\d+\.\d+)$/, '$1.0');
const OUT = path.resolve(arg('--out', 'dist-app'));
if (!STAGE || !fs.existsSync(path.join(STAGE, 'app', 'desktop', 'server.mjs'))) { console.error('usage: node electron/package.mjs --stage "<dir>/EBL Workbench Pro" --version <x.y.z> --out <dir>'); process.exit(2); }
const mods = process.env.EBW_BUILDER_MODULES || path.join(process.env.LOCALAPPDATA || path.join(process.env.HOME || '', '.local', 'share'), 'ebl-workbench-electron', 'node_modules');
const { build, Platform, Arch } = createRequire(path.join(mods, 'noop.js'))('electron-builder');
const ELECTRON = '45.4.1';
const plat = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';

// the app's own folder: main.mjs and a package.json (electron-builder reads name, version, main from it)
const appDir = path.join(OUT, '.app-src');
fs.rmSync(appDir, { recursive: true, force: true }); fs.mkdirSync(appDir, { recursive: true });
fs.copyFileSync(path.join(here, 'main.mjs'), path.join(appDir, 'main.mjs'));
fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ name: 'ebl-workbench-pro', productName: 'EBL Workbench Pro', version: VERSION, description: 'EBL Workbench Pro: electron-beam lithography from layout to resist profile', author: 'Peter Bøggild, DTU Physics', main: 'main.mjs', type: 'module' }, null, 2));
const ico = [path.join(STAGE, 'EBL Workbench Pro.ico'), path.join(here, '..', 'tools', 'pro-package', 'EBL Workbench Pro.ico'), path.join(here, '..', '..', 'EBL Workbench Pro.ico')].find((f) => fs.existsSync(f));

const config = {
  appId: 'dk.dtu.eblworkbench.pro', productName: 'EBL Workbench Pro', electronVersion: ELECTRON,
  directories: { app: appDir, output: OUT },
  files: ['main.mjs', 'package.json'],
  asar: true,
  // the Pro folder, minus what the Electron app replaces: its Node, its start scripts and README
  extraResources: [{ from: STAGE, to: 'ebw', filter: ['**/*', '!app/node/**', '!Start EBL Workbench Pro.*', '!start-ebl-workbench-pro.sh', '!README.txt'] }],
  // the zip's name from win.artifactName; the installer's own from nsis.artifactName
  win: { target: ['nsis', 'zip'], artifactName: 'EBL-Workbench-Pro-windows-${arch}-app.${ext}', ...(ico ? { icon: ico } : {}) },
  nsis: { oneClick: true, perMachine: false, artifactName: 'EBL-Workbench-Pro-windows-x64-setup.${ext}' },
  mac: { target: [{ target: 'dmg', arch: [arch] }], identity: null, category: 'public.app-category.education' },
  dmg: { artifactName: 'EBL-Workbench-Pro-macos-${arch}.${ext}' },
  linux: { target: ['AppImage'], category: 'Science', artifactName: 'EBL-Workbench-Pro-linux-${arch}.${ext}' },
  // macOS on Apple Silicon starts only signed code: sign the app ad hoc (no Apple Developer ID; not notarised), with the
  // native core and libomp inside
  afterPack: async (ctx) => {
    if (ctx.electronPlatformName !== 'darwin') return;
    const appPath = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
  },
  publish: null,
};
const targets = { win: Platform.WINDOWS, mac: Platform.MAC, linux: Platform.LINUX }[plat].createTarget(null, Arch[arch]);
// projectDir: electron-builder reads package.json there (CI runs this from the repository root, which has none)
const files = await build({ targets, config, projectDir: appDir });
console.log(files.filter((f) => !f.endsWith('.blockmap')).map((f) => `${f}  ${(fs.statSync(f).size / 1e6).toFixed(1)} MB`).join('\n'));
