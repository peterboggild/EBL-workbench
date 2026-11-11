// The PSF tab in Monte Carlo mode with the trajectory view: screenshots with tracks, with the
// deposition overlay, zoomed to the resist, and at a browser zoom of 150 % (page zoom = the pixel ratio
// and the CSS width change together, which is what stretched the labels).
//   node test/probe-traj-shot.mjs [outdir]
import path from 'node:path';
import fs from 'node:fs';
import { launch } from './cdp.js';
import { pageUrl } from './lib.js';
const OUT = path.resolve(process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), 'out'));
fs.mkdirSync(OUT, { recursive: true });
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitText = async (sel, re, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const t = await ev(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`); if (re.test(t)) return t; await page.sleep(200); } return 'TIMEOUT'; };
try {
  await page.goto(pageUrl('?fresh=1'));
  await page.clickEl('#tabs button[data-tab="psf"]');
  console.log('mode:', await ev(`document.getElementById('psfMode').value`), '| panel shown:', await ev(`getComputedStyle(document.getElementById('trajPanel')).display`));
  console.log('tracks:', await waitText('#trajStatus', /ms/));
  await page.sleep(400);
  await page.screenshot(path.join(OUT, 'traj-1-tracks.png'));
  await ev(`(() => { const c = document.getElementById('trajDep'); c.checked = true; c.dispatchEvent(new Event('change')); })()`);
  console.log('dep:', await waitText('#trajStatus', /deposition: /, 60000));
  await page.sleep(300);
  await page.screenshot(path.join(OUT, 'traj-2-dep.png'));
  await page.clickEl('#trajResist');
  console.log('dep resist:', await waitText('#trajStatus', /deposition: /, 60000));
  await page.sleep(500);
  await page.screenshot(path.join(OUT, 'traj-3-resist.png'));
  // browser zoom 150 %: CSS viewport 1067 px wide at a pixel ratio of 1.5
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1067, height: 667, deviceScaleFactor: 1.5, mobile: false });
  await page.sleep(1500);
  const sz = await ev(`JSON.stringify(['psfPlot','psfCum','trajPlot'].map((id) => { const c = document.getElementById(id); return [id, c.clientWidth, c.width, +(c.width / c.clientWidth).toFixed(3)]; }))`);
  console.log('canvas css width / bitmap width / ratio at 150 %:', sz);
  await page.screenshot(path.join(OUT, 'traj-4-zoom150.png'));
  console.log('errors:', page.consoleErrors.join(' | ').slice(0, 600) || 'none');
} finally { await page.close(); }
