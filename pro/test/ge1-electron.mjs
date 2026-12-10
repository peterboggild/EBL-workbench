// Gate GE1 (2026-12-10) — EBL Workbench Pro as an Electron app from source (PLAN-ELECTRON-WASM.md, stage E1):
// the window shows the page served by the Pro backend (native core on), the page's heavy work reaches the
// core from inside the app, a second launch does not start a second app, and quitting leaves no backend or
// core process behind. Needs %LOCALAPPDATA%\ebl-workbench-electron (electron 45.4.1 + playwright).
//   node test/ge1-electron.mjs
import path from 'node:path';
import fs from 'node:fs';
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { check, section, summary } from './lib.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(process.env.LOCALAPPDATA || '', 'ebl-workbench-electron');
// EBW_APP_EXE: a packaged app (electron/package.mjs: win-unpacked/EBL Workbench Pro.exe) instead of the source run
const exe = process.env.EBW_APP_EXE || path.join(build, 'node_modules', 'electron', 'dist', 'electron.exe');
const main = path.join(here, '..', 'electron', 'main.mjs');
const appArgs = process.env.EBW_APP_EXE ? [] : [main];
const { _electron } = createRequire(path.join(build, 'noop.js'))('playwright');
// processes whose command line mentions this source tree's backend or core (ours only)
const ours = () => {
  try {
    const out = execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { (($_.Name -eq 'electron.exe' -or $_.Name -eq 'node.exe' -or $_.Name -eq 'EBL Workbench Pro.exe') -and $_.CommandLine -like '*server.mjs*--no-open*') -or $_.Name -eq 'ebw-core.exe' } | ForEach-Object { $_.ProcessId.ToString() + ' ' + $_.Name }"`, { encoding: 'utf8' });
    return out.split(/\r?\n/).filter(Boolean);
  } catch { return []; }
};

section('The app starts, with the Pro backend and the native core');
const before = ours();
const t0 = Date.now();
const appE = await _electron.launch({ executablePath: exe, args: appArgs, timeout: 90000 });
try {
  const win = await appE.firstWindow({ timeout: 90000 });
  await win.waitForLoadState('load');
  await win.waitForFunction(() => !!window.__workbench, null, { timeout: 60000 });
  const t = (Date.now() - t0) / 1000;
  const info = await win.evaluate(async () => {
    const h = await (await fetch('/api/ebw/hello')).json();
    return { url: location.href, title: document.title, hello: h, tabs: [...document.querySelectorAll('#tabs button')].map((b) => b.textContent.trim()).filter(Boolean).length };
  });
  check('the window shows the Workbench from the local backend', /^http:\/\/127\.0\.0\.1:\d+\/EBL%20Workbench\.html$/.test(info.url) && info.tabs >= 6, `${info.url} · ${info.tabs} tabs · ${t.toFixed(1)} s to open`);
  check('the backend is Pro\'s, with its native core and all helpers', info.hello.app === 'ebw-desktop' && !!info.hello.core && info.hello.helpers >= 1, `${info.hello.cores} threads, ${info.hello.helpers} helpers, core ${info.hello.core?.version} (${info.hello.core?.threads} threads)`);
  const wt = await appE.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle()));
  check('one window, titled EBL Workbench Pro (with its version when installed)', wt.length === 1 && /^EBL Workbench Pro( v\d+\.\d+(\.\d+)?)?$/.test(wt[0]), JSON.stringify(wt));

  section('The page uses the native core from inside the app');
  // the page's own route to the core (the one the Monte Carlo, the correction and KOH take): an echo
  const mc = await win.evaluate(async () => {
    const n = window.__workbench.native?.();
    if (!n) return { none: true };
    await n.ready;
    const r = await n.request('echo', { n: 5 }).catch((e) => ({ error: e.message }));
    const d = r && r.data ? Array.from(r.data) : null;
    return { connected: n.connected, supports: [...(n.supports || [])], echo: d };
  });
  check('the native core is connected in the window and answers', mc.connected && mc.supports.includes('mcBatches') && JSON.stringify(mc.echo) === '[0,0.5,1,1.5,2]', JSON.stringify(mc).slice(0, 300));

  section('One app at a time');
  const second = spawn(exe, appArgs, { stdio: 'ignore' });
  const code = await new Promise((r) => { second.on('exit', r); setTimeout(() => r('still running'), 15000); });
  const wins = await appE.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  check('a second launch hands over to the first and exits', code === 0 && wins === 1, `second exited with ${code}, windows ${wins}`);
} catch (e) {
  check('the app ran', false, String(e && e.stack || e));
} finally {
  section('Quitting');
  await appE.close().catch(() => {});
}
await new Promise((r) => setTimeout(r, 2500));
const left = ours().filter((l) => !before.includes(l));
check('quitting leaves no backend and no native core running', left.length === 0, left.join(', ') || 'none left');
summary('GE1 Electron app (E1)');
