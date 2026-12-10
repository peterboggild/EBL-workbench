// Starts EBL Workbench Pro as a desktop app from source (stage E1): Electron from the build folder outside
// Dropbox (%LOCALAPPDATA%\ebl-workbench-electron, or EBW_ELECTRON = the electron executable), running main.mjs.
//   node electron/run.mjs [extra Electron/Chromium switches]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(process.env.LOCALAPPDATA || path.join(process.env.HOME || '', '.local', 'share'), 'ebl-workbench-electron');
const exe = process.env.EBW_ELECTRON || path.join(build, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron');
if (!fs.existsSync(exe)) {
  console.error(`Electron not found at ${exe}.\nOnce per computer:  mkdir "${build}" && cd "${build}" && npm install electron@45.4.1`);
  process.exit(1);
}
const child = spawn(exe, [path.join(here, 'main.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
