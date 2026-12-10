// Probe (Peter, 2026-12-10: "fracture removed all structures"): run Fracture & correct on the SQUID project
// as a user does, press Use as writing data, and count what the writing library holds against the layout.
// argv[2] method (fracLR default, frac, fracQuick), argv[3] 'chip' to correct one chip instead of the wafer.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const method = process.argv[2] || 'fracLR';
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
// shapes reached from the top cell (instances counted), per layer, for any library
const COUNT = `(lib) => { const memo = new Map(); const per = (n) => { if (memo.has(n)) return memo.get(n); const c = lib.cells[n]; const m = {};
  if (!c) { memo.set(n, m); return m; }
  for (const s of c.shapes || []) m[s.layer] = (m[s.layer] || 0) + 1;
  for (const r of c.refs || []) { const k = (r.cols || 1) * (r.rows || 1); for (const [l, v] of Object.entries(per(r.cell))) m[l] = (m[l] || 0) + k * v; }
  memo.set(n, m); return m; }; return { top: lib.top, cells: Object.keys(lib.cells).length, perLayer: per(lib.top) }; }`;
const zoomShot = async (name) => {
  if (!process.env.SHOTS) return;
  await ev(`(() => { const T = __workbench.exposureTab, st = T.state; const s = ${+(process.env.ZS || 12)}; st.view.s = s; st.view.ox = ${-6885000} - st.W * s / 2; st.view.oy = ${15115000} + st.H * s / 2; T.show(); })()`);
  for (let k = 0; k < 120; k++) { await page.sleep(1000); const busy = await ev(`/computing/.test(document.body.innerText)`); if (!busy) break; }
  await page.sleep(800); await page.screenshot(process.env.SHOTS + '/' + name);
};
try {
  await page.goto(process.env.EBW_BASE ? process.env.EBW_BASE + '/EBL%20Workbench.html?fresh=1' : pageUrl('?fresh=1')); await ev('window.confirm = () => true'); await page.sleep(1500);
  { const pj = JSON.parse(fs.readFileSync(file, 'utf8')); if (process.argv[3] === 'chip') pj.library.top = 'CHIP'; await ev(`__workbench.openText(${JSON.stringify(JSON.stringify(pj))}, 'squid.ebw.json')`); } await page.sleep(2500);
  console.log('layout  :', await ev(`JSON.stringify((${COUNT})(__workbench.app.project.library))`));
  await ev(`__workbench.app.showTab('exposure')`); await page.sleep(1500);
  await ev(`(() => { const e = document.getElementById('exPcMethod'); e.value = ${JSON.stringify(method)}; e.dispatchEvent(new Event('change')); })()`);
  console.log('scope   :', await ev(`document.getElementById('exFrScope')?.value`));
  if (process.env.SHOTS) await page.screenshot(process.env.SHOTS + '/frac-1-before.png');
  await zoomShot('frac-z1-before.png');
  const t0 = Date.now();
  await ev(`document.getElementById('exFrRun').click()`);
  for (let k = 0; k < 900; k++) {
    await page.sleep(1000);
    const s = JSON.parse(await ev(`JSON.stringify({ busy: document.getElementById('exFrRun').disabled, status: document.getElementById('exFrStatus').innerText })`));
    if (!s.busy) { console.log(`finished after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${s.status}`); break; }
  }
  if (process.env.SHOTS) await page.screenshot(process.env.SHOTS + '/frac-2-fractured.png');
  await ev(`document.getElementById('exFrApply').click()`); await page.sleep(2500);
  if (process.env.SHOTS) { for (let k = 0; k < 120; k++) { await page.sleep(1000); const s = await ev(`[...document.querySelectorAll('div,span')].find((e) => e.children.length === 0 && /computing/.test(e.textContent))?.textContent || ''`); if (!s) break; }
    await page.sleep(1000); await page.screenshot(process.env.SHOTS + '/frac-3-applied.png');
    console.log('map status:', await ev(`[...document.querySelectorAll('div')].find((e) => /Delivered dose ·|cells of/.test(e.textContent) && e.children.length === 0)?.textContent || '?'`));
    await zoomShot('frac-z2-applied.png');
    await ev(`__workbench.app.showTab('layout')`); await page.sleep(2000); await page.screenshot(process.env.SHOTS + '/frac-4-pattern.png'); }
  console.log('writing :', await ev(`JSON.stringify(__workbench.app.project.writing ? (${COUNT})(__workbench.app.project.writing.library) : null)`));
  console.log('in the junction:', await ev(`(() => { const L = __workbench.app.project.writing.library, X0 = -6885000, Y0 = 15115000, R = 1500, out = [];
    const walk = (n, ox, oy, depth) => { const c = L.cells[n]; if (!c || depth > 8) return;
      for (const s of c.shapes) { const xs = s.pts.map((p) => p[0] + s.cx + ox), ys = s.pts.map((p) => p[1] + s.cy + oy);
        if (Math.max(...xs) < X0 - R || Math.min(...xs) > X0 + R || Math.max(...ys) < Y0 - R || Math.min(...ys) > Y0 + R) continue;
        out.push([s.layer, s.kind || '?', Math.round(Math.min(...xs) - X0), Math.round(Math.max(...xs) - X0), Math.round(Math.min(...ys) - Y0), Math.round(Math.max(...ys) - Y0), Math.round(s.writeDose ?? s.dose)].join(' ')); }
      for (const r of c.refs || []) for (let i = 0; i < (r.cols || 1); i++) for (let j = 0; j < (r.rows || 1); j++) {
        const x = ox + r.x + i * (r.colStep?.[0] || 0) + j * (r.rowStep?.[0] || 0), y = oy + r.y + i * (r.colStep?.[1] || 0) + j * (r.rowStep?.[1] || 0);
        walk(r.cell, x, y, depth + 1); } };
    walk(L.top, 0, 0, 0); return out.length + ' fragments: ' + out.sort().join(' | '); })()`));
  console.log('stats   :', await ev(`JSON.stringify(__workbench.app.project.writing?.stats || null).slice(0, 900)`));
  console.log('layout after:', await ev(`JSON.stringify((${COUNT})(__workbench.app.project.library))`));
  console.log('console errors:', page.consoleErrors.slice(0, 3).join(' | ') || 'none');
} finally { await page.close(); }
