// Minimal Chrome DevTools Protocol driver for the browser gates (no puppeteer): launches
// headless Chrome, opens a page, sends real input events, evaluates, takes screenshots.
// Uses Node's built-in WebSocket (Node ≥ 22).

import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// strict: Chrome as a student has it — without --allow-file-access-from-files, so a page opened from
// file:// has the opaque origin 'null' (blob workers made inside a worker are refused there). Also EBW_STRICT=1.
export async function launch({ width = 1500, height = 1000, strict = process.env.EBW_STRICT === '1' } = {}) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(path.join(tmpdir(), 'ebw-chrome-'));
  // EBW_GPU=1: a visible window on the real GPU (for timing the canvas; SwiftShader is a CPU renderer)
  const gpu = process.env.EBW_GPU === '1';
  const proc = spawn(CHROME, [
    ...(gpu ? [] : ['--headless=new']), `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    ...(gpu ? ['--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']),
    ...(strict ? [] : ['--allow-file-access-from-files']), '--hide-scrollbars', `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let k = 0; k < 100 && !target; k++) {
    await sleep(100);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch { /* not up yet */ }
  }
  if (!target) { proc.kill(); throw new Error('Chrome did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
    } else if (msg.method) listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });

  const consoleErrors = [], consoleAll = [];
  listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      consoleAll.push(`${m.params.type}: ${text}`);
      if (m.params.type === 'error') consoleErrors.push(text);
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') consoleErrors.push(m.params.entry.text);
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');

  const page = {
    send, consoleErrors, consoleAll,
    async goto(url) {
      const loaded = new Promise((res) => listeners.push((m) => { if (m.method === 'Page.loadEventFired') res(); }));
      await send('Page.navigate', { url });
      await loaded;
      await sleep(300);
    },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async mouse(type, x, y, { button = 'left', modifiers = 0, clickCount = 1, buttons } = {}) {
      const b = buttons ?? (type === 'mouseReleased' ? 0 : button === 'left' ? 1 : button === 'right' ? 2 : 4);
      await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && b === 0 ? 'none' : button, buttons: b, modifiers, clickCount });
    },
    async drag(x0, y0, x1, y1, { steps = 8, button = 'left', modifiers = 0 } = {}) {
      await page.mouse('mouseMoved', x0, y0, { buttons: 0, modifiers });
      await page.mouse('mousePressed', x0, y0, { button, modifiers });
      for (let k = 1; k <= steps; k++) await page.mouse('mouseMoved', x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, { button, modifiers });
      await page.mouse('mouseReleased', x1, y1, { button, modifiers });
      await sleep(60);
    },
    async click(x, y, opts = {}) { await page.drag(x, y, x, y, { steps: 1, ...opts }); },
    async wheel(x, y, deltaY) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }); await sleep(30); },
    async key(key, { code, text, modifiers = 0, keyCode } = {}) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: code || key, text, modifiers, windowsVirtualKeyCode: keyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: code || key, modifiers, windowsVirtualKeyCode: keyCode });
      await sleep(30);
    },
    async screenshot(file) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async rect(selector) {
      return page.eval(`(() => { const e0 = document.querySelector(${JSON.stringify(selector)}); const r0 = e0.getBoundingClientRect(); if (r0.bottom > innerHeight || r0.top < 60) e0.scrollIntoView({ block: 'center' }); const r = e0.getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width/2, cy: r.top + r.height/2}; })()`);
    },
    // centre of an element, refusing if something else would receive the click there
    async clickEl(selector) {
      const r = await page.rect(selector);
      const ok = await page.eval(`(() => { const t = document.elementFromPoint(${r.cx}, ${r.cy}); const want = document.querySelector(${JSON.stringify(selector)}); return !!t && (t === want || want.contains(t)); })()`);
      if (!ok) throw new Error(`${selector} is covered at its centre`);
      await page.click(r.cx, r.cy);
    },
    sleep,
    async close() {
      // Chrome may close the socket before it answers: never wait more than 3 s for the reply
      await Promise.race([send('Browser.close').catch(() => { /* already gone */ }), sleep(3000)]);
      ws.close();
      await sleep(300);
      proc.kill();
      try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold files */ }
    },
  };
  return page;
}
