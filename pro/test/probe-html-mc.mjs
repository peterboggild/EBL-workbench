import { launch } from './cdp.js';
import { pageUrl } from './lib.js';
const page = await launch({ width: 1400, height: 900, strict: true });
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1000);
  await page.clickEl('#tabs button[data-tab="psf"]'); await page.sleep(300);
  for (const [id, v] of [['psfMode', 'mc'], ['mcKeV', 50], ['mcMaxN', 400000], ['mcErr', 0]]) await page.eval(`(() => { const e = document.getElementById('${id}'); e.value = '${v}'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
  await page.clickEl('#mcRun');
  const t0 = Date.now(); while (Date.now() - t0 < 300000 && !(await page.eval(`!!(__workbench.app.project.psf.mc && !document.getElementById('mcRun').disabled)`))) await page.sleep(100);
  console.log('HTML wall ' + (Date.now() - t0) + ' ms; progress line: ' + await page.eval(`document.getElementById('mcProgress').textContent`));
} finally { await page.close(); }
