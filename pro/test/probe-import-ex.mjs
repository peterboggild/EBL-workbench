// Import a GDS in the built page, open Exposure, report console errors and the status lines.
import path from 'node:path';
import { launch } from './cdp.js';
import { pageUrl } from './lib.js';
const FILE = path.resolve(process.argv[2]);
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
try {
  await page.send('DOM.enable');
  await page.goto(process.env.EBW_URL || pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.__errs = []; window.addEventListener('error', (e) => __errs.push(e.message + ' @ ' + (e.error && e.error.stack || '').split(String.fromCharCode(10)).slice(0,4).join(' | '))); window.addEventListener('unhandledrejection', (e) => __errs.push('rej ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)))`);
  await page.clickEl('#btnImportGds');
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
  await page.sleep(2500);
  console.log('modal:', (await ev(`document.getElementById('gdsSum')?.textContent || ''`)).slice(0, 160));
  await page.clickEl('#modalBack [data-primary]');
  await page.sleep(2000);
  console.log('cells:', await ev(`JSON.stringify(Object.fromEntries(Object.entries(__workbench.app.project.library.cells).map(([k,c])=>[k,[c.shapes.length,c.refs.length]])))`));
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await page.sleep(5000);
  console.log('errors:', JSON.stringify(await ev('window.__errs')), '| console:', page.consoleErrors.join(' | ').slice(0, 800));
  console.log('status:', await ev(`[...document.querySelectorAll('#tab-exposure .hint')].map(e=>e.textContent).filter(t=>/annot|rror/.test(t)).join(' || ').slice(0,400)`));
} finally { await page.close(); }
