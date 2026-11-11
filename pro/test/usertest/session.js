// Synthetic-user sessions: one long-lived headless Chrome per persona, driven step by step from
// small scripts, so the app keeps its state (and autosave) between steps like a real session.
//
//   node test/usertest/session.js start <name>     launch Chrome (detached), open the Workbench
//   node test/usertest/session.js stop <name>      close it
//
//   import { connect } from './session.js';
//   const s = await connect('novice');
//   await s.ui();                       // what is on screen: tabs, buttons, fields, values, hints
//   await s.clickText('Run Monte Carlo'); await s.fill('#mcKeV', 50); await s.choose('#mcSub', 'Si');
//   await s.shot('03-mc-result');       // → test/usertest/<name>/03-mc-result.png
//   await s.close();                    // detaches; Chrome keeps running
//
// Everything goes through real input events or the same DOM events a user's action fires.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.resolve(HERE, '..', '..', '..', 'EBL Workbench.html');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORTS = { novice: 9811, advanced: 9822, check: 9833, explorer: 9844 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dirOf = (name) => { const d = path.join(HERE, name); mkdirSync(d, { recursive: true }); return d; };
const profileOf = (name) => path.join(process.env.LOCALAPPDATA || HERE, 'ebw-usertest', name + '-profile');

async function targets(port) { return (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); }

export async function start(name, { width = 1600, height = 1000 } = {}) {
  const port = PORTS[name] || 9850;
  try { await targets(port); console.log(`${name}: already running on ${port}`); return; } catch { /* start it */ }
  mkdirSync(profileOf(name), { recursive: true });
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileOf(name)}`,
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--allow-file-access-from-files', '--hide-scrollbars', `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', pathToFileURL(HTML).href,
  ], { stdio: 'ignore', detached: true });
  proc.unref();
  for (let k = 0; k < 100; k++) { await sleep(100); try { if ((await targets(port)).some((t) => t.type === 'page')) break; } catch { /* not yet */ } }
  console.log(`${name}: Chrome on port ${port}, ${HTML}`);
}

export async function connect(name) {
  const port = PORTS[name] || 9850;
  const list = await targets(port);
  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }
    else if (msg.method) listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const errors = [];
  listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  });
  await send('Runtime.enable');
  const dir = dirOf(name);
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.join(dir, 'downloads') }).catch(() => {});
  // dialogs (alert/confirm/prompt) are recorded and answered
  let dialogAnswer = null;
  await send('Page.enable');
  listeners.push(async (m) => {
    if (m.method === 'Page.javascriptDialogOpening') {
      appendFileSync(path.join(dir, 'dialogs.log'), `${new Date().toISOString()} ${m.params.type}: ${m.params.message}\n`);
      await send('Page.handleJavaScriptDialog', { accept: true, promptText: dialogAnswer ?? m.params.defaultPrompt ?? '' });
      dialogAnswer = null;
    }
  });

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: o.button || (type === 'mouseMoved' ? 'none' : 'left'), buttons: o.buttons ?? (type === 'mousePressed' || (type === 'mouseMoved' && o.drag) ? 1 : 0), clickCount: o.clickCount || 1, modifiers: o.modifiers || 0 });
  const rectOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height}; })()`);

  const s = {
    errors, send, eval: ev, sleep,
    // A compact "what do I see" listing of the visible UI, in reading order.
    async ui({ all = false } = {}) {
      return ev(`(() => {
        const vis = (e) => { if (e.tagName !== 'SUMMARY' && e.closest('details:not([open])')) return false; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return false; let p = e; while (p) { if (getComputedStyle(p).display === 'none') return false; p = p.parentElement; } return true; };
        const label = (e) => { if (e.id) { const l = document.querySelector('label[for="' + e.id + '"]'); if (l) return l.textContent.trim(); } const lab = e.closest('label'); if (lab) return lab.textContent.trim(); let p = e.previousElementSibling; if (p && p.classList.contains('label')) return p.textContent.trim(); const par = e.parentElement; const l2 = par && par.querySelector('.label'); return l2 ? l2.textContent.trim() : ''; };
        const out = [];
        const tab = document.querySelector('#tabs button.active'); out.push('ACTIVE TAB: ' + (tab ? tab.textContent.trim() : '?'));
        out.push('TABS: ' + [...document.querySelectorAll('#tabs button')].map(b => b.textContent.trim()).join(' | '));
        const root = document.querySelector('.tab.active') || document.body;
        const els = [...document.querySelectorAll('header button, .topbar button')].concat([...root.querySelectorAll('button, input, select, textarea, .section-title, .hint, .pill, details > summary, canvas')]);
        for (const e of els) {
          if (!${all} && !vis(e)) continue;
          const r = e.getBoundingClientRect(), pos = '@' + Math.round(r.left + r.width/2) + ',' + Math.round(r.top + r.height/2);
          const sel = e.id ? '#' + e.id : '';
          if (e.tagName === 'BUTTON') out.push('[button] "' + e.textContent.trim().slice(0, 50) + '" ' + sel + ' ' + pos + (e.disabled ? ' (disabled)' : '') + (e.title ? ' title="' + e.title + '"' : ''));
          else if (e.tagName === 'SELECT') out.push('[select] ' + label(e).slice(0, 50) + ' ' + sel + ' = "' + (e.selectedOptions[0]?.textContent || '') + '" options: ' + [...e.options].map(o => o.textContent).join(' / ').slice(0, 300) + (e.disabled ? ' (disabled)' : ''));
          else if (e.tagName === 'INPUT' && (e.type === 'checkbox' || e.type === 'radio')) out.push('[' + e.type + '] ' + label(e).slice(0, 70) + ' ' + sel + ' = ' + e.checked + (e.disabled ? ' (disabled)' : ''));
          else if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') out.push('[field] ' + label(e).slice(0, 60) + ' ' + sel + ' = "' + e.value + '"' + (e.disabled ? ' (disabled)' : '') + ' ' + pos);
          else if (e.tagName === 'CANVAS') out.push('[canvas] ' + sel + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + pos);
          else if (e.tagName === 'SUMMARY') out.push('[details] "' + e.textContent.trim() + '" ' + (e.parentElement.open ? '(open)' : '(closed)') + ' ' + pos);
          else { const t = e.textContent.trim().replace(/\\s+/g, ' '); if (t) out.push((e.classList.contains('section-title') ? '## ' : '   ') + t.slice(0, 400)); }
        }
        const toast = document.querySelector('.toast, #toast'); if (toast && vis(toast)) out.push('TOAST: ' + toast.textContent.trim());
        return out.join('\\n');
      })()`);
    },
    // the help text behind a "?" marker next to some text
    async tips(filter = '') {
      return ev(`[...document.querySelectorAll('.tab.active .q[data-tip], .q[data-tip]')].filter(q => q.getBoundingClientRect().width > 0).map(q => (q.parentElement.textContent.replace('?', '').trim().slice(0, 60)) + ' :: ' + q.dataset.tip.replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ')).filter(t => t.toLowerCase().includes(${JSON.stringify(filter.toLowerCase())})).join('\\n')`);
    },
    async click(x, y, o = {}) { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, o); await mouse('mouseReleased', x, y, o); await sleep(120); },
    async dblclick(x, y) { await s.click(x, y); await mouse('mousePressed', x, y, { clickCount: 2 }); await mouse('mouseReleased', x, y, { clickCount: 2 }); await sleep(120); },
    async drag(x0, y0, x1, y1, steps = 10, o = {}) {
      await mouse('mouseMoved', x0, y0, o); await mouse('mousePressed', x0, y0, o);
      for (let k = 1; k <= steps; k++) await mouse('mouseMoved', x0 + (x1 - x0) * k / steps, y0 + (y1 - y0) * k / steps, { ...o, drag: true });
      await mouse('mouseReleased', x1, y1, o); await sleep(120);
    },
    async move(x, y) { await mouse('mouseMoved', x, y); await sleep(60); },
    async wheel(x, y, dy) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }); await sleep(60); },
    async clickSel(sel) { const r = await rectOf(sel); if (!r) throw new Error('no element ' + sel); await s.click(r.x, r.y); },
    // click a visible button / tab / summary / label by its text
    async clickText(text, { exact = false } = {}) {
      const r = await ev(`(() => { const want = ${JSON.stringify(text)}; const cand = [...document.querySelectorAll('button, summary, label, a, [data-tab], .tool, option')].filter(e => { const r = e.getBoundingClientRect(); const t = e.textContent.trim(); return r.width > 0 && r.height > 0 && (${exact} ? t === want : t.includes(want)); }); const e = cand[0]; if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, n:cand.length}; })()`);
      if (!r) throw new Error('nothing visible with the text "' + text + '"');
      await s.click(r.x, r.y);
    },
    // type into a field like a user: click, select all, type, then Tab (fires input + change)
    async fill(sel, value) {
      await s.clickSel(sel);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
      await send('Input.insertText', { text: String(value) });
      await s.key('Tab');
      await sleep(150);
    },
    async type(text) { await send('Input.insertText', { text: String(text) }); await sleep(80); },
    async key(key, { modifiers = 0 } = {}) {
      const codes = { Enter: 13, Tab: 9, Escape: 27, Delete: 46, Backspace: 8, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
      const kc = codes[key] ?? key.toUpperCase().charCodeAt(0);
      const code = codes[key] ? key : key.length === 1 ? (/\d/.test(key) ? 'Digit' + key : 'Key' + key.toUpperCase()) : key;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode: kc, text: key.length === 1 && !modifiers ? key : undefined });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: kc });
      await sleep(80);
    },
    // pick an option in a <select> by its visible text (what choosing from the dropdown does)
    async choose(sel, optionText) {
      const ok = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'no element'; const o = [...e.options].find(o => o.textContent.trim() === ${JSON.stringify(optionText)}) || [...e.options].find(o => o.textContent.includes(${JSON.stringify(optionText)})); if (!o) return 'options: ' + [...e.options].map(o => o.textContent).join(' / '); e.focus(); e.value = o.value; e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); return 'ok'; })()`);
      if (ok !== 'ok') throw new Error(`choose ${sel} "${optionText}": ${ok}`);
      await sleep(150);
    },
    answerNextDialog(text) { dialogAnswer = String(text); },
    async waitText(sel, re, ms = 60000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { const t = await ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent || ''`); if (new RegExp(re).test(t)) return t; await sleep(250); }
      throw new Error(`timeout waiting for ${re} in ${sel}`);
    },
    async shot(file, { full = false } = {}) {
      const p = path.join(dir, file.endsWith('.png') ? file : file + '.png');
      const params = { format: 'png' };
      if (full) { const m = await send('Page.getLayoutMetrics'); params.clip = { x: 0, y: 0, width: m.cssContentSize.width, height: m.cssContentSize.height, scale: 1 }; params.captureBeyondViewport = true; }
      const r = await send('Page.captureScreenshot', params);
      writeFileSync(p, Buffer.from(r.data, 'base64'));
      return p;
    },
    async scrollTo(sel) { await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(150); },
    async scroll(dy) { await ev(`window.scrollBy(0, ${dy})`); await sleep(150); },
    journal(text) { appendFileSync(path.join(dir, 'journal.md'), text.endsWith('\n') ? text : text + '\n'); },
    async close() { ws.close(); await sleep(50); },
  };
  return s;
}

export async function stop(name) {
  const port = PORTS[name] || 9850;
  try {
    const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    const ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((res) => { ws.onopen = res; });
    ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await sleep(300); ws.close();
    console.log(`${name}: stopped`);
  } catch { console.log(`${name}: not running`); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, name] = process.argv.slice(2);
  if (cmd === 'start') await start(name);
  else if (cmd === 'stop') await stop(name);
  else console.log('usage: node session.js start|stop <name>');
}
