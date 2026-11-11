import { launch } from './cdp.js';
import { pathToFileURL, fileURLToPath } from 'node:url';
const page = await launch({ width: 1280, height: 1500 });
try {
  await page.goto(pathToFileURL('C:/Users/pbog/Dropbox/ACTIVITIES/00 VSCODE/dex-2dphys.github.io/tools/ebl-workbench/index.html').href);
  await page.sleep(800);
  await page.screenshot(fileURLToPath(new URL('./out/landing-ebw.png', import.meta.url)));
  console.log('links:', await page.eval(`[...document.querySelectorAll('a.btn')].map((a) => a.textContent + ' -> ' + a.getAttribute('href')).join('\\n')`));
  console.log('image loaded:', await page.eval(`document.querySelector('.shot img').naturalWidth`));
  console.log('errors:', page.consoleErrors.join(' | ') || 'none');
} finally { await page.close(); }
