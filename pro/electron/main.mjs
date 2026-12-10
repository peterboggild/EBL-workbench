// EBL Workbench Pro as a desktop app (PLAN-ELECTRON-WASM.md, stage E1, 2026-12-10).
//
// The same page and the same backend as Pro, without a browser: Electron runs desktop/server.mjs as a child
// process on its own Node (ELECTRON_RUN_AS_NODE), on a free port, waits until it answers /api/ebw/hello, and
// shows the page in its window. The backend starts the native core as before; quitting the app stops both.
//   node electron/run.mjs            (from source/; finds Electron in %LOCALAPPDATA%\ebl-workbench-electron)
// EBW_ROOT: the folder holding "EBL Workbench.html" (default: the folder above source/, where build.js writes it).
import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// from source: source/desktop/server.mjs, the page one folder up. Installed (electron/package.mjs): the assembled
// Pro folder sits in resources/ebw — the page, tutorial/ and modules/ there, desktop/ and src/ in its app/ folder
const BASE = app.isPackaged ? path.join(process.resourcesPath, 'ebw') : null;
const SOURCE = BASE ? path.join(BASE, 'app') : path.resolve(here, '..');
const ROOT = process.env.EBW_ROOT ? path.resolve(process.env.EBW_ROOT) : BASE || path.resolve(SOURCE, '..');
const PAGE = 'EBL Workbench.html';
const ICON = [path.join(ROOT, 'EBL Workbench Pro.ico'), path.join(SOURCE, 'tools', 'pro-package', 'EBL Workbench Pro.ico')].find((f) => fs.existsSync(f));
// with its version once installed (the package version, from the release tag: pro-v1.14 → 1.14.0 → v1.14)
const TITLE = app.isPackaged ? `EBL Workbench Pro v${app.getVersion().replace(/\.0$/, '')}` : 'EBL Workbench Pro';

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, backend = null, port = 0, quitting = false;

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.unref(); s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const hello = (p) => new Promise((resolve) => {
  const r = http.get({ host: '127.0.0.1', port: p, path: '/api/ebw/hello', timeout: 1500 }, (res) => {
    let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => { try { resolve(JSON.parse(s)); } catch { resolve(null); } });
  });
  r.on('error', () => resolve(null)); r.on('timeout', () => { r.destroy(); resolve(null); });
});

// the backend: exactly what "Start EBL Workbench Pro" runs, minus opening a browser
async function startBackend() {
  port = await freePort();
  backend = spawn(process.execPath, [path.join(SOURCE, 'desktop', 'server.mjs'), '--port', String(port), '--no-open'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', EBW_ROOT: ROOT }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  backend.stdout.on('data', (d) => process.stdout.write(`[backend] ${d}`));
  backend.stderr.on('data', (d) => process.stderr.write(`[backend] ${d}`));
  backend.on('exit', (code) => {
    backend = null;
    if (!quitting) { dialog.showErrorBox(TITLE, `The Workbench backend stopped unexpectedly (exit code ${code}). The app closes; start it again.`); app.quit(); }
  });
  for (let k = 0; k < 600; k++) {
    const h = await hello(port);
    if (h && h.app === 'ebw-desktop') return h;
    if (!backend) throw new Error('the backend stopped while starting');
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the backend did not answer within a minute');
}

const local = (u) => u.startsWith(`http://127.0.0.1:${port}/`);
function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1000, minHeight: 640, title: TITLE, show: false, backgroundColor: '#ffffff',
    ...(ICON ? { icon: ICON } : {}),
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
  // the window's title is the app's, whatever the page calls itself (its build stamp is in the About box)
  win.on('page-title-updated', (e) => e.preventDefault());
  // links leaving the Workbench (GitHub, papers, DTU) open in the default browser; its own pages stay here
  win.webContents.setWindowOpenHandler(({ url }) => { if (local(url)) return { action: 'allow' }; shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!local(url)) { e.preventDefault(); shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
  win.loadURL(`http://127.0.0.1:${port}/${encodeURIComponent(PAGE)}`);
}

function menu() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [mac ? { role: 'close' } : { role: 'quit', label: 'Exit' }] },
    { role: 'editMenu' },                           // copy / paste in fields (macOS needs the menu for the keys)
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'EBL Workbench on GitHub', click: () => shell.openExternal('https://github.com/peterboggild/EBL-workbench') },
      { label: 'The Workbench page', click: () => shell.openExternal('https://peterboggild.github.io/EBL-workbench/') },
    ] },
  ]));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());                // one window: closing it ends the app, on macOS too
app.on('before-quit', () => { quitting = true; if (backend) backend.kill(); });
app.whenReady().then(async () => {
  menu();
  try {
    const h = await startBackend();
    console.log(`${TITLE}: backend on port ${port}, ${h.cores} threads, ${h.helpers} helpers, native core ${h.core ? h.core.version + ' (' + h.core.threads + ' threads)' : 'none'}`);
    createWindow();
  } catch (e) {
    dialog.showErrorBox(TITLE, `The Workbench could not start: ${e.message}`);
    quitting = true; if (backend) backend.kill(); app.quit();
  }
});
