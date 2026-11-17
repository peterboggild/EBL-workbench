// Module jeol9500: the JEOL JBX-9500FS at DTU Nanolab (a machine module, in the Modules tab).
// Plans one write of the Workbench's pattern: beam condition, write time (JEOL's time model fitted to its
// wrtest estimates), dose ranks (MODULAT), the jobdeck (.jdf) and schedule (.sdf). Data: profile.js;
// physics and file formats: plan.js; the tab: tab.js. Author of the machine data: Francisca D'Rozario.
//
// Built into the page (source/modules.json); `node build.js --module jeol9500` makes it a stand-alone
// module file as well (jeol9500.ebw-module.js), e.g. for Pro's modules folder.

import { mountJeolTab, JEOL_CSS } from './tab.js';

const fmt = (d) => (d >= 100 ? d.toFixed(0) : d.toPrecision(3));

export default {
  id: 'jeol9500',
  apiVersion: 1,
  name: 'JEOL JBX-9500FS (DTU Nanolab)',
  version: '1.0.0',
  kind: 'machine',
  description: 'Plan a write on the JEOL JBX-9500FS at DTU Nanolab: beam current, write time, dose ranks and the job files.',
  author: "Francisca D'Rozario, Peter Bøggild (2DPHYS, DTU)",
  label: 'JEOL 9500',
  title: 'Plan a write on the JEOL JBX-9500FS at DTU Nanolab — write time, dose ranks, job files',
  oldTabs: ['jeol'],
  css: JEOL_CSS,
  projectKey: 'jeol',
  tutorials: [
    { id: 'jl-warnings', title: 'Warnings, common mistakes and pitfalls', warn: true, blurb: 'Machine-specific numbers, the 10 ns limit, RESIST and ranks, BEAMER, what you still do by hand.' },
    { id: 'jl-plan', title: 'Plan a write: current and write time', blurb: 'The pattern, the beam condition, where the time goes, and choosing a current.' },
    { id: 'jl-files', title: 'Dose ranks and the job files', blurb: "RESIST and the ranks, the jobdeck and schedule, BEAMER, and comparing with JEOL's estimate." },
  ],
  // the Analysis tab's calibrated dose becomes RESIST, the absolute dose of the nominal
  doseTargets: [{
    label: 'Use in JEOL 9500', title: 'RESIST in the JEOL 9500 module',
    apply(host, dose) { host.data().baseDose = +dose.toPrecision(4); host.markDirty(); return `RESIST in the JEOL 9500 module set to ${fmt(dose)} µC/cm² (the absolute dose of the nominal).`; },
  }],
  mount: (host, root) => mountJeolTab(host, root),
};
