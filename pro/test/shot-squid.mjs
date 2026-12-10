// Screenshots of the SQUID example: Pattern Studio (wafer, chip D3) and Fab Studio flow f1 (3D) — for looking at.
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const out = path.join(SRC_ROOT, 'test', 'out'); fs.mkdirSync(out, { recursive: true });
const page = await launch({ width: 1700, height: 1050 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(1000);
  await ev(`__workbench.app.showTab('layout')`); await page.sleep(500); await page.clickEl('#btnFit'); await page.sleep(1500);
  await page.screenshot(path.join(out, 'squid-wafer.png'));
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);
  await ev(`(async () => { await __workbench.fabTab._test.openFlow('f1'); })()`); await page.sleep(9000);
  await page.clickEl('#fabView3D'); await page.sleep(3000);
  await page.screenshot(path.join(out, 'squid-f1-3d.png'));
  await page.clickEl('#fabViewCross'); await page.sleep(1500);
  await page.screenshot(path.join(out, 'squid-f1-cross.png'));
} finally { await page.close(); }
