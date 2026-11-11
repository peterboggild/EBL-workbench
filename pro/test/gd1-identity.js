// DSW gate D1: the DSW page IS the HTML page (EBL Workbench/DSW-PLUGIN-PLAN.md §4, checks 1+2).
//
// Both builds must come from one build run (same stamp): test/build.ps1 in the bundle does that.
// For every state (each tab, each tab's tutorial menu) both pages are put in the same state at
// the same window size, then compared two independent ways:
//   1. DOM signature — every visible element: tag, id, classes, form values, options, its own
//      text, disabled state and box rounded to 1 px. Differences must be in the allowance file.
//   2. Pixels — full-window screenshots, compared pixel for pixel outside the allowed regions.
// The allowance file (test/dsw-allowed-diffs.json) is the ONLY place an intended difference
// may be declared; it is printed so nobody can miss what it excuses.
//
//   node test/gd1-identity.js          (EBW_DSW_URL overrides the DSW page; skips without a host)

import { launch } from './cdp.js';
import { check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { inflateSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const DSW = process.env.EBW_DSW_URL || 'http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html';
const HTML = pathToFileURL(path.join(SIMS_DIR, 'EBL Workbench.html')).href;
const OUT = path.join(SRC_ROOT, 'test', 'out', 'identity');
mkdirSync(OUT, { recursive: true });
const ALLOW = JSON.parse(readFileSync(path.join(SRC_ROOT, 'test', 'dsw-allowed-diffs.json'), 'utf8'));
try { const r = await fetch(DSW); if (!r.ok) throw new Error(r.status); }
catch (e) { console.log(`GD1 identity: SKIPPED — no DSW host at ${DSW} (${e.message})`); process.exit(0); }

section('Allowed differences (test/dsw-allowed-diffs.json)');
for (const a of ALLOW.text) console.log(`  text   /${a.pattern}/ → ${a.as}   (${a.why})`);
for (const a of ALLOW.regions) console.log(`  region ${a.selector}   (${a.why})`);
for (const a of ALLOW.elements || []) console.log(`  element ${a.selector} ${a.prop}   (${a.why})`);

// ---------------------------------------------------------------- PNG (8-bit RGB/RGBA, no interlace)
function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12]) throw new Error('unsupported PNG'); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error('PNG colour type ' + ct);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      line[x] = (line[x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] = k < bpp ? line[x * bpp + k] : 255;
    prev = line;
  }
  return { w, h, data: out };
}

// ---------------------------------------------------------------- page side
const SIGNATURE = `(() => {
  const norm = ${JSON.stringify(ALLOW.text)}.map((a) => [new RegExp(a.pattern, 'g'), a.as]);
  const clean = (s) => { s = (s || '').replace(/\\s+/g, ' ').trim(); for (const [re, as] of norm) s = s.replace(re, as); return s; };
  const skipProps = ${JSON.stringify(ALLOW.elements || [])};
  const lines = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script,style')) continue;
    const r = el.getBoundingClientRect();
    if (!el.getClientRects().length || r.width === 0 && r.height === 0) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ');
    const skip = new Set(skipProps.filter((a) => el.matches(a.selector)).map((a) => a.prop));
    const parts = [el.tagName.toLowerCase(), el.id && '#' + el.id, el.classList.length && '.' + [...el.classList].sort().join('.')];
    if (!skip.has('box')) parts.push('@' + [r.x, r.y, r.width, r.height].map(Math.round).join(','));
    if ('value' in el && el.tagName !== 'LI' && el.tagName !== 'BUTTON' && !skip.has('value')) parts.push('v=' + clean(String(el.value)));
    if (el.disabled) parts.push('disabled');
    if (el.tagName === 'SELECT') parts.push('opts=' + [...el.options].map((o) => clean(o.text) + (o.disabled ? '(x)' : '')).join('|'));
    if (el.tagName === 'INPUT' && !skip.has('range')) parts.push('range=' + [el.min, el.max, el.step].join('/'));
    if (el.title && !skip.has('title')) parts.push('title=' + clean(el.title));
    const t = clean(own); if (t && !skip.has('text')) parts.push('"' + t + '"');
    lines.push(parts.filter(Boolean).join(' '));
  }
  const regions = [];
  for (const a of ${JSON.stringify(ALLOW.regions)}) for (const el of document.querySelectorAll(a.selector)) {
    const r = el.getBoundingClientRect(); if (r.width && r.height) regions.push([r.x - 2, r.y - 2, r.right + 2, r.bottom + 2].map(Math.round));   // 2 px: antialiased glyph edges
  }
  return { lines, regions };
})()`;

const STATES = [];
for (const tab of ['layout', 'psf', 'exposure', 'fab', 'analysis']) {
  STATES.push({ name: `tab ${tab}`, tab });
  if (tab !== 'analysis') STATES.push({ name: `tab ${tab} + tutorial menu`, tab, menu: true });
}

async function open(url, label) {
  const page = await launch({ width: 1500, height: 950 });
  await page.goto(url + '?fresh=1');
  await page.eval(`new Promise((r) => { const t = setInterval(() => { if (window.__workbench) { clearInterval(t); r(); } }, 50); })`);
  await page.eval(`new Promise((r) => setTimeout(r, 2800))`);    // tutorial-video probes + first draws settle
  page.label = label;
  return page;
}
async function enter(page, s) {
  await page.eval(`(() => { document.querySelector('#tutMenu')?.remove?.(); document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); document.querySelector('#tabs button[data-tab="${s.tab}"]').click(); })()`);
  if (s.tab === 'exposure') await page.eval(`new Promise((r) => { const t0 = Date.now(); const t = setInterval(() => { if (/cells of/.test(document.getElementById('exStatus').textContent) || Date.now() - t0 > 30000) { clearInterval(t); r(); } }, 100); })`);
  if (s.menu) await page.eval(`document.querySelector('.tut-t[data-module="${s.tab}"]').click()`);
  await page.eval(`new Promise((r) => setTimeout(r, 700))`);
  await page.eval(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
}

const A = await open(HTML, 'html'), B = await open(DSW, 'dsw');
// GD1_SELFTEST=1: shift one style by 1 px on the DSW page only — every state must then FAIL,
// which is what proves the check can see a difference that small.
if (process.env.GD1_SELFTEST) await B.eval(`(() => { const s = document.createElement('style'); s.textContent = '.tut-t{margin-left:-1px !important}'; document.head.appendChild(s); })()`);
try {
  section('Same build');
  const ta = await A.eval('document.title'), tb = await B.eval('document.title');
  check('both pages are the same build (same stamp)', ta === tb, `${ta} | ${tb}`);
  const be = await B.eval('__workbench.backend');
  check('the DSW page runs the DSW transport', be === 'dsw', be);

  for (const s of STATES) {
    section(s.name);
    await enter(A, s); await enter(B, s);
    const [sa, sb] = [await A.eval(SIGNATURE), await B.eval(SIGNATURE)];
    const diff = [];
    const n = Math.max(sa.lines.length, sb.lines.length);
    for (let i = 0; i < n && diff.length < 12; i++) if (sa.lines[i] !== sb.lines[i]) diff.push(`  html: ${sa.lines[i]}\n  dsw : ${sb.lines[i]}`);
    check(`DOM signature identical (${sa.lines.length} elements)`, sa.lines.length === sb.lines.length && !diff.length, diff.length ? '\n' + diff.join('\n') : '');

    const shot = async (p) => Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    const [pa, pb] = [await shot(A), await shot(B)];
    const [ia, ib] = [decodePng(pa), decodePng(pb)];
    let bad = 0, bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1;
    const masked = (x, y) => [...sa.regions, ...sb.regions].some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
    if (ia.w === ib.w && ia.h === ib.h) {
      for (let y = 0; y < ia.h; y++) for (let x = 0; x < ia.w; x++) {
        const k = (y * ia.w + x) * 4;
        if (ia.data[k] !== ib.data[k] || ia.data[k + 1] !== ib.data[k + 1] || ia.data[k + 2] !== ib.data[k + 2]) {
          if (masked(x, y)) continue;
          bad++; bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
        }
      }
    } else bad = -1;
    const tag = s.name.replace(/[^a-z0-9]+/gi, '-');
    if (bad) { writeFileSync(path.join(OUT, tag + '-html.png'), pa); writeFileSync(path.join(OUT, tag + '-dsw.png'), pb); }
    check('pixels identical outside the allowed regions', bad === 0,
      bad < 0 ? `sizes ${ia.w}x${ia.h} vs ${ib.w}x${ib.h}` : bad ? `${bad} px differ in [${bx0},${by0}]-[${bx1},${by1}]; shots in test/out/identity` : `${ia.w}x${ia.h}`);
  }
} finally { await A.close(); await B.close(); }
process.exitCode = summary('GD1 identity') ? 1 : 0;
