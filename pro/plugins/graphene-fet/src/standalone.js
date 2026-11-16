// Graphene FET on its own page (Graphene FET.html): the shell in the document, the 16:9 stage fitted
// to the window. The same app runs inside EBL Workbench as plugin graphene-fet (../plugin.js).

import { SHELL_CSS, SHELL_HTML, fitStage } from './ui/shell.js';
import { setRoot } from './ui/util.js';
import { startApp } from './ui/main.js';

const style = document.createElement('style');
style.textContent = SHELL_CSS;
document.head.appendChild(style);
document.body.insertAdjacentHTML('afterbegin', SHELL_HTML);
setRoot(document);
const fit = fitStage(document, document.body);
fit();
const app = startApp({ mode: 'standalone' });
let raf = 0;
addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { fit(); app.redraw(); }); });
