import { launch } from './cdp.js';
import { fileURLToPath } from 'node:url';
const page = await launch({ width: 1500, height: 900, strict: true });
try {
  await page.goto('http://127.0.0.1:8089/EBL%20Workbench.html'); await page.sleep(2500);
  await page.screenshot(fileURLToPath(new URL('./out/pro-package-page.png', import.meta.url)));
  console.log('ok');
} finally { await page.close(); }
