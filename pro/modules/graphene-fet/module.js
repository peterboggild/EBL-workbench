// Module graphene-fet: the Graphene FET transport lab in EBL Workbench's Modules tab ("Graphene FET device").
// The same code as the stand-alone page (src/standalone.js): the app is mounted in a shadow root, so its
// styles and element ids stay apart from the Workbench's, and its 16:9 stage is fitted to the space.
// In the Workbench the device comes straight from Fab Studio's current flow (host.fabSnapshot()).
//
// One build makes both:  node build.js  (in this folder) → Graphene FET.html and graphene-fet.ebw-module.js
// (built into the Workbench page too, through source/modules.json)

import { SHELL_CSS, SHELL_HTML, fitStage } from './src/ui/shell.js';
import { setRoot } from './src/ui/util.js';
import { startApp } from './src/ui/main.js';

export default {
  id: 'graphene-fet',
  apiVersion: 1,
  name: 'Graphene FET — transport lab',
  version: '1.0.0',
  kind: 'device',
  description: 'Measure the graphene transistor made in Fab Studio: probes on the electrodes, gate sweeps, a finite-element transport model, the bands, hysteresis and gate breakdown.',
  author: 'Peter Bøggild (2DPHYS, DTU)',
  label: 'Graphene FET device',
  title: 'Measure the graphene transistor made in Fab Studio: conductance against gate voltage, from a finite-element model',
  oldTabs: ['transport'],
  projectKey: 'transport',
  mount(host, root) {
    const box = document.createElement('div');
    box.style.cssText = 'position:relative;width:100%;display:flex;align-items:center;justify-content:center;background:#d9dce2;border-radius:10px;overflow:hidden;';
    root.appendChild(box);
    const shadow = box.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${SHELL_CSS}</style>${SHELL_HTML}`;
    setRoot(shadow);
    const fit = fitStage(shadow, box);
    // its height: from its top down to the bottom of the window
    const size = () => { const top = box.getBoundingClientRect().top; box.style.height = Math.max(320, innerHeight - Math.max(0, top) - 8) + 'px'; return fit(); };
    let app = null, raf = 0;
    addEventListener('resize', () => { if (!host.isActive()) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { size(); app?.redraw(); }); });
    return {
      // the app starts the first time the module is shown (its canvases need a size)
      show() { size(); if (!app) app = startApp({ mode: 'module', host }); app.show(); },
      reset() {},
      get app() { return app; },
    };
  },
};
