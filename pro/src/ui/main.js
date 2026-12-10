// EBL Workbench — app shell: tabs (File I/O first, Modules last), project files, autosave.
// Tabs not built yet say what they will hold.

import { $, esc, initTips, toast, download, pickFile, store, openModal, readFile, busyStep, busyDone, BIG_FILE, numField, readNum } from './dom.js';
import { createLayoutEditor } from './layout/editor.js';
import { demoProject, makeProject, projectFromJSON, projectToJSON } from '../core/project.js';
import { createPsfTab } from './psf/psftab.js';
import { createExposureTab } from './exposure/exposuretab.js';
import { createFabTab } from './fab/fabtab.js';
import { createModuleHost, installGlobalRegistry } from '../modules/host.js';
import BUILTIN_MODULES from 'ebw:builtin-modules';   // source/modules.json, resolved by build.js
import { createAnalysisTab, ANALYSIS_CSS } from './analysis/analysistab.js';
import { createResistsTab, RESISTS_CSS } from './resists/resiststab.js';
import { applyCorrection, clearCorrection } from '../core/pec/pershape.js';
import { installShortcutCard } from './shortcuts.js';
import { installGdsIO } from './gdsio.js';
import { installTutorials, setModuleTutorials } from './tutorials.js';
import { BACKEND, nativeCore } from './native.js';
import { localBackend } from './local.js';
import { installSettings, setModuleHost } from './settings.js';
import { installAssistant } from './ai/assistant.js';
import { installFabAssistant } from './ai/fabassistant.js';

/* global __BUILD_DATE__, __EBW_VERSION__ */
const BUILD = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : 'dev';
const VERSION = typeof __EBW_VERSION__ !== 'undefined' ? __EBW_VERSION__ : 'dev';
const vLabel = VERSION === 'dev' ? 'dev' : `v${VERSION}`;
const AUTOSAVE_KEY = 'ebl-workbench-autosave-v1';

const app = {
  project: demoProject(),
  fileName: null,
  tab: 'layout',
  version: 0,                                   // bumped on every change to layout or PSF
  isTabActive: (t) => app.tab === t,
  // a layout or PSF change makes applied writing data (fractured correction) stale: it is kept for
  // inspection but no longer used for exposure until it is run again
  onChange: () => { staleWriting('layout'); app.version++; scheduleAutosave(); },
  psfChanged: () => { staleWriting('PSF'); app.version++; scheduleAutosave(); },
  writingChanged: () => { app.version++; scheduleAutosave(); },
  markDirty: () => scheduleAutosave(),          // saved state changed, results did not
  nominalDose: () => editor?.state?.nominalDose ?? 100,   // µC/cm², Pattern Studio's nominal dose
  editorView: () => { const v = editor.getView(); return v; },
  exposureCutLine: () => { const l = exposureTab.state.line; return l ? { a: [...l.a], b: [...l.b] } : { a: [0, 0], b: [20000, 0] }; },
  applyCorrection: (doses) => editor.mutate('proximity correction applied', (lib) => applyCorrection(lib, doses)),
  clearCorrection: () => editor.mutate('proximity correction cleared', (lib) => clearCorrection(lib)),
};

// ---------------------------------------------------------------- tabs
function showTab(t) {
  // a tab that is gone: a module's own tab from before the Modules tab (a saved session), else Pattern Studio
  if (!document.getElementById('tab-' + t)) { const id = app.modules?.find(t); if (id) { app.modules.showModule(id); return; } t = 'layout'; }
  app.tab = t;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + t));
  if (t === 'layout') { editor.resize(); editor.render(); }
  if (t === 'psf') psfTab.show();
  if (t === 'resists') resistsTab.show();
  if (t === 'exposure') exposureTab.show();
  if (t === 'fab') fabTab.show();
  if (t === 'analysis') analysisTab.show();
  if (t === 'modules') app.modules?.show();
}
app.showTab = showTab;

// ---------------------------------------------------------------- About (click the name in the title bar)
// Pro: does the native core run? (the macOS quarantine can block it; the Workbench then computes in JavaScript)
function coreStatus() {
  const h = app.backendInfo;
  if (!h) return '';
  return h.core
    ? `<p><b>Pro:</b> the native core runs (${esc(String(h.core.version))}, ${h.core.threads} threads) — Monte Carlo, correction and KOH run on all processor cores.</p>`
    : `<p style="color:#b45309"><b>Pro, without the native core:</b> the backend runs, but its native core does not start, so the heavy parts compute in JavaScript (everything works, but slower). On macOS this is usually the download quarantine: in Terminal, type <code>xattr -dr com.apple.quarantine&nbsp;</code>, drag the EBL Workbench Pro folder into the window, press Enter, and start again.</p>`;
}
function showAbout() {
  openModal({ title: 'About the EBL Workbench', narrow: false, html: `<div class="about">
    <p>The EBL Workbench is for teaching and learning electron-beam lithography — self-study and experimentation — and for serious pattern design, testing and preparation: pattern, point spread function, resist, proximity correction, fabrication, analysis and the write itself.</p>
    <p>It was programmed by Claude Code (Anthropic's AI coding assistant). It is based on a series of visualisation and simulation programs that <b>Peter Bøggild</b> at 2DPHYS, Department of Physics, Technical University of Denmark (DTU), developed over 20 years of teaching electron-beam lithography. <b>Francisca D'Rozario</b>, also at 2DPHYS, contributed the JEOL JBX-9500 module, and her GDS Creator inspired the AI assistant in Pattern Studio.</p>
    <p><b>The current version is designed to match the machine (the JEOL JBX-9500FS), the processes and the resists available in the DTU Nanolab cleanroom at DTU.</b> Elsewhere, the physics holds, but the machine module, the process presets and the resist library's anchors will not apply as they are.</p>
    <p>The tutorial videos (the green <b>T</b> beside each tab) are AI-generated.</p>
    <p>Free to use for students and staff at DTU. Users outside DTU must ask for permission first: Peter Bøggild, <a href="mailto:pbog@dtu.dk">pbog@dtu.dk</a>. Questions, bug reports and suggestions are welcome at the same address.</p>
    ${coreStatus()}
    <p class="hint"><b>Version ${esc(vLabel)}</b> · build ${esc(BUILD)} UTC${document.title.includes('Pro') ? ' · Pro (desktop backend)' : ''} · <a href="https://github.com/peterboggild/EBL-workbench" target="_blank" rel="noopener">github.com/peterboggild/EBL-workbench</a></p></div>`,
    buttons: [{ label: 'Close', primary: true }] });
}
$('brand').addEventListener('click', (e) => { if (!e.target.closest('.pro')) showAbout(); });
$('brand').addEventListener('keydown', (e) => { if (e.key === 'Enter') showAbout(); });
app.showAbout = showAbout;
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
// the project's name in the title bar opens File I/O; File I/O's links open the tabs that have their own files
$('fileName').addEventListener('click', () => showTab('file'));
$('fileName').addEventListener('keydown', (e) => { if (e.key === 'Enter') showTab('file'); });
for (const a of document.querySelectorAll('#tab-file [data-goto]')) a.addEventListener('click', (e) => { e.preventDefault(); showTab(a.dataset.goto); });

// ---------------------------------------------------------------- placeholders for tabs not built yet
const SOON = {};
for (const [k, [title, items]] of Object.entries(SOON)) {
  $('soon-' + k).innerHTML = `<h2>${esc(title)}</h2>`
    + `<p class="hint">Not built yet. This tab will hold:</p><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}

function staleWriting(why) {
  const w = app.project.writing; if (w && w.active) { w.active = false; w.stale = why; }
  const p = app.project.pershape; if (p && p.applied && !p.stale) p.stale = why;      // applied per-shape doses: flag them (they stay on the shapes)
}

// ---------------------------------------------------------------- project files
// The whole working state, for Save and autosave (full = false: large rasters only if small).
function collectSession(full = true) {
  return { tab: app.tab === 'file' ? 'layout' : app.tab, module: modules.selected(), editor: editor.getSession(), psf: psfTab.getSession(), exposure: exposureTab.getSession(full), fab: fabTab.getSession() };
}
function snapshot(full) {
  app.project.view = editor.getView();
  let writing = app.project.writing;
  // the browser autosave keeps large writing data out (it is in every saved file)
  if (!full && writing && JSON.stringify(writing.library).length > 1.5e6) writing = null;
  return projectToJSON({ ...app.project, writing, session: collectSession(full) });
}
function applySession(s) {
  if (!s) return;
  try {
    editor.setSession(s.editor); psfTab.setSession(s.psf); exposureTab.setSession(s.exposure); fabTab.setSession(s.fab);
    if (s.module) modules.select(modules.find(s.module) || s.module);   // find: also a module's earlier id
    if (s.tab) showTab(s.tab);
  } catch (e) { console.warn('session restore:', e); toast('Part of the saved session could not be restored (the layout and PSF are fine).'); }
}

function setProject(p, name, { fit = true } = {}) {
  app.project = { library: p.library, psf: p.psf, view: p.view ?? null, settings: p.settings ?? {}, fab: p.fab ?? null, writing: p.writing ?? null };
  fabTab?.reset();
  app.modules?.resetAll();
  analysisTab?.reset();
  exposureTab?.reset();
  app.fileName = name;
  app.version++;
  showName();
  // a saved view wins when restoring a session; a freshly opened file is fitted to the window
  const useView = p.view && !fit;
  editor.loadProject(!useView && !p.session);
  if (useView || (p.session && p.view)) editor.setView(p.view);
  applySession(p.session);
  if (app.tab === 'file') showTab('layout');      // New, Open, Demo or an import from File I/O: show what came in
  scheduleAutosave();
}
function showName() {
  $('fileName').textContent = app.fileName || '';
  $('fioName').textContent = !app.fileName ? 'a new project (not saved yet)' : app.fileName === 'demo' ? 'the demo pattern' : app.fileName;
}

$('btnNew').onclick = () => {
  if (!confirm('Start a new, empty project? (Save first if you want to keep this one.)')) return;
  setProject(makeProject(), null);
  editor.render();
};
$('btnDemo').onclick = () => {
  if (!confirm('Replace the current layout with the demo pattern?')) return;
  setProject(demoProject(), 'demo');
};
// Save: one .ebw.json with everything (layout, PSF and Monte Carlo result, correction, raster
// correction, Fab recipe, every tab's settings and views). The first Save asks for a name.
function saveAs(name) {
  const base = name.replace(/(\.ebw)?\.json$/i, '').trim() || 'project';
  const text = snapshot(true);
  download(`${base}.ebw.json`, text);
  app.fileName = `${base}.ebw.json`; showName();
  toast(`Saved <b>${esc(base)}.ebw.json</b> (${(text.length / 1024).toFixed(0)} kB) to your downloads — everything: layout, PSF and Monte Carlo result, corrections, Fab recipe, and every tab's settings.`, 6000);
  scheduleAutosave();
}
function askName(title) {
  const cur = app.fileName && app.fileName !== 'demo' ? app.fileName.replace(/(\.ebw)?\.json$/i, '') : '';
  openModal({
    title, html: `<div class="label">Project name</div><input class="field" id="saveName" value="${esc(cur || 'project')}"><div class="hint" style="margin-top:6px;">Saved as <i>name</i>.ebw.json in your downloads folder.</div>`,
    onOpen: (box) => { const e = box.querySelector('#saveName'); e.focus(); e.select(); e.onkeydown = (ev) => { if (ev.key === 'Enter') box.querySelector('[data-primary]').click(); }; },
    buttons: [{ label: 'Cancel' }, { label: 'Save', primary: true, fn: (box) => saveAs(box.querySelector('#saveName').value) }],
  });
}
$('btnSave').onclick = () => { if (app.fileName && app.fileName !== 'demo') saveAs(app.fileName); else askName('Save project'); };
$('btnSaveAs').onclick = () => askName('Save project as');
installGdsIO(app, { setProject });
app.openProject = (p, name) => setProject(p, name);      // a tab that builds a project (the Analysis example)
$('btnOpen').onclick = () => pickFile('.json,application/json', (text, name) => {
  try {
    const p = projectFromJSON(text);
    setProject(p, name, { fit: true });
    toast(p.source === 'pps' ? `Imported a Pattern Studio export. ${esc((p.notes || []).join(' '))}` : `Opened <b>${esc(name)}</b>.`, 5000);
  } catch (e) { alert(`Could not open ${name}:\n${e.message}`); }
});

// drag & drop a project onto the window
window.addEventListener('dragover', (e) => { e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  let text;
  try { text = await readFile(f, false); } catch (err) { alert(`Could not read ${f.name}:\n${err.message}`); return; }
  try { await busyStep(f.size >= BIG_FILE, `Opening <b>${esc(f.name)}</b> — building the layout…`, () => { setProject(projectFromJSON(text), f.name); toast(`Opened <b>${esc(f.name)}</b>.`); }); }
  catch (err) { alert(`Could not open ${f.name}:\n${err.message}`); }
  finally { busyDone(); }
});

// ---------------------------------------------------------------- autosave (per browser, convenience only)
let autosaveTimer = null;
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    let ok = false;
    try { ok = store.set(AUTOSAVE_KEY, JSON.stringify({ name: app.fileName, json: snapshot(false) })); } catch { ok = false; }
    $('stSave').textContent = $('fioSaved').textContent = ok ? `autosaved ${new Date().toLocaleTimeString()}` : 'autosave unavailable — use Save';
  }, 700);
}

// ---------------------------------------------------------------- start
initTips();
const editor = createLayoutEditor(app);
installSettings();                               // ⚙ Settings in the title bar (the AI assistant's provider and key)
const assistant = installAssistant(app, editor); // ✦ AI assistant in Pattern Studio
const psfTab = createPsfTab(app);
{ const css = document.createElement('style'); css.textContent = RESISTS_CSS; document.head.appendChild(css); }
const resistsTab = createResistsTab(app);       // the resist library (before Fab and Analysis, which read it)
app.resists = resistsTab;
const exposureTab = createExposureTab(app);
app.exposure = exposureTab.client;
const fabTab = createFabTab(app);
app.fabSnapshot = (o) => fabTab.snapshot(o);   // for modules (2D FET measures Fab Studio's device)
const fabAi = installFabAssistant(app, fabTab);   // ✦ a process written in words, at the top of the flow column
// modules (machine-, device- and application-specific, DESIGN §12): the built-in ones, then any kept in
// this browser, all in the Modules tab (a dropdown picks one). The Pro backend's modules/ folder is read
// once it answers; a file there with a built-in module's id replaces the built-in copy.
const modules = createModuleHost(app, Object.freeze({ $, esc, toast, download, pickFile, openModal, numField, readNum }),
  { select: $('moduleSel'), info: $('moduleInfo'), panes: $('modulePanes'), empty: $('moduleEmpty') });
app.modules = modules;
setModuleHost(modules);
for (const def of BUILTIN_MODULES) modules.register(def, 'built in');
installGlobalRegistry(modules);
modules.loadKept();
modules.mountAll();
setModuleTutorials(modules.tutorials());
{ const css = document.createElement('style'); css.textContent = ANALYSIS_CSS; document.head.appendChild(css); }
const analysisTab = createAnalysisTab(app, { psfTab, modules });
installShortcutCard(app);                       // hold K: shortcuts of the tab in use
const tutorials = installTutorials();            // green T beside each tab: that module's video tutorials
modules.onChange(() => { setModuleTutorials(modules.tutorials()); tutorials.refresh(); });
// served by the Pro backend: say so in the title bar (and how many threads its native core has)
localBackend().then((h) => {
  if (!h) return;
  app.backendInfo = h;
  const brand = document.querySelector('.brand');
  if (brand && !brand.querySelector('.pro')) {
    brand.classList.add('has-pro');
    brand.querySelector('.ver')?.remove();
    brand.insertAdjacentHTML('beforeend', `<span class="pro" title="${h.core ? `Native core ${esc(String(h.core.version))}: Monte Carlo, short range, solve and KOH in C++ on ${h.core.threads} threads.` : 'The Pro backend runs the fractured correction; no native core was found, so it runs in JavaScript.'} The computer's memory (${h.memGB} GB) is available to the correction.">PRO ${esc(vLabel)}${h.core ? ` · ${h.core.threads} threads` : ''}</span>`);
  }
  document.title = `EBL Workbench Pro ${vLabel}`;
  modules.loadFromFolder().then((n) => { if (n) toast(`${n} module${n > 1 ? 's' : ''} loaded from the modules folder.`); });
}).catch(() => {});
window.__workbench = { app, editor, assistant, fabAi, psfTab, resistsTab, exposureTab, fabTab, modules, showModule: (id) => modules.showModule(id), get jeolTab() { return modules.instance('jeol9500'); }, analysisTab, tutorials, BUILD, backend: BACKEND, native: nativeCore,     // inspection hook
  saveText: () => snapshot(true), openText: (text, name) => setProject(projectFromJSON(text), name) };
// session-only changes (views, cut-line, 3D settings) do not trigger an autosave: save on leaving
const saveNow = () => { try { store.set(AUTOSAVE_KEY, JSON.stringify({ name: app.fileName, json: snapshot(false) })); } catch { /* storage full or blocked */ } };
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
setInterval(() => { if (document.visibilityState === 'visible') saveNow(); }, 30000);

let restored = false;
const params = new URLSearchParams(location.search);
if (!params.has('fresh')) {
  const saved = store.get(AUTOSAVE_KEY);
  if (saved) {
    try {
      const o = JSON.parse(saved);
      const p = projectFromJSON(o.json);
      setProject(p, o.name, { fit: false });
      restored = true;
      toast('Restored your last session from this browser. <b>Demo</b> or <b>New</b> start over.', 4000);
    } catch { store.del(AUTOSAVE_KEY); }
  }
}
if (!restored) setProject(demoProject(), 'demo');
document.title = `EBL Workbench ${vLabel} (${BUILD})`;
// the version beside the name (the browser version; Pro shows it in its badge instead)
$('brand').insertAdjacentHTML('beforeend', ` <span class="ver" title="EBL Workbench ${esc(vLabel)}, build ${esc(BUILD)} UTC">${esc(vLabel)}</span>`);
