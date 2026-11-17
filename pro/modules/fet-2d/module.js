// Module fet-2d: the 2D FET transport lab in EBL Workbench's Modules tab ("2D FET").
// The same code as the stand-alone page (src/standalone.js): the app is mounted in a shadow root, so its
// styles and element ids stay apart from the Workbench's, and its 16:9 stage is fitted to the space.
// In the Workbench the device comes straight from Fab Studio's current flow (host.fabSnapshot()).
//
// One build makes both:  node build.js  (in this folder) → 2D FET.html and fet-2d.ebw-module.js
// (built into the Workbench page too, through source/modules.json)

import { SHELL_CSS, SHELL_HTML, fitStage } from './src/ui/shell.js';
import { setRoot } from './src/ui/util.js';
import { startApp } from './src/ui/main.js';

export default {
  id: 'fet-2d',
  apiVersion: 1,
  name: '2D FET — transport lab',
  version: '1.0.0',
  kind: 'device',
  description: 'Measure the transistor made in Fab Studio, with a 2D channel of graphene, hBN/graphene/hBN or MoS₂: probes on the electrodes, gate sweeps, a finite-element transport model, the bands, hysteresis and gate breakdown.',
  author: 'Peter Bøggild (2DPHYS, DTU)',
  label: '2D FET',
  title: 'Measure the 2D transistor made in Fab Studio (graphene, hBN/graphene/hBN or MoS₂): conductance against gate voltage, from a finite-element model',
  oldTabs: ['transport', 'graphene-fet'],   // its tab and its id before 2026-11-17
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
