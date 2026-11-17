// Modules: machine-, device- and application-specific parts of the Workbench (DESIGN.md §12).
//
// A module is one object (its definition) that the Workbench mounts in the Modules tab, where a
// dropdown picks the one shown. It sees the Workbench only through the host API below, so the same
// code is built into the page (the built-in modules listed in source/modules.json, bundled by build.js)
// or loaded at run time as one .js file (`node build.js --module <id>` → <id>.ebw-module.js):
//   - Standard (file://): ⚙ Settings → Modules → Load module file…  (kept in this browser)
//   - Pro: every *.js file in the modules/ folder beside the page is loaded at start
// A module file registers itself with
//   globalThis.EBLWorkbench.registerModule(def)        (or queues itself in globalThis.EBLWorkbenchModules)
// A file with the id of a built-in module replaces the built-in copy (a newer version, or a module spun
// out of the page); switching the file off or removing it brings the built-in copy back.
//
// Definition (module API 1):
//   id          unique, lower case ('jeol9500')
//   apiVersion  1
//   name, version, kind ('machine' | 'device' | 'process' | 'analysis'), description, author
//   label       its name in the Modules dropdown ('JEOL 9500'); title: a longer line shown beside it
//   css         optional style text, added once (scope it to #module-<id>)
//   projectKey  where the module's saved settings live: project.settings[projectKey] (kept in the project
//               file even when the module is missing, so nothing is lost by opening a project elsewhere)
//   tutorials   optional [{ id, title, blurb, warn }] → videos tutorial/videos/<id>.mp4 (T beside Modules)
//   doseTargets optional [{ label, title, apply(host, doseUCcm2) → message }]  offered by the Analysis tab
//   oldTabs     optional tab ids it had before the Modules tab (saved sessions that were on them open it)
//   mount(host, root) → { show(), reset(), ... }   builds the module inside root (its own <div>)
// Host API: project() library() writing() data() version() nominalDose() isActive() markDirty() showTab()
//   showModule(id) exportGds() fabSnapshot({peek}) and ui {$, esc, toast, download, pickFile, openModal,
//   numField, readNum}
// (Until 2026-11-17 these were called plugins, each with a tab of its own: a definition with tab
// {id, label, title} is still accepted, and so is a file that calls registerPlugin.)

export const MODULE_API = 1;
export const MODULE_KINDS = { machine: 'Machines', device: 'Devices', process: 'Processes', analysis: 'Analysis' };
const DISABLED_KEY = 'ebw-modules-disabled';
const USER_KEY = 'ebw-modules-user';
const SELECTED_KEY = 'ebw-module-selected';

const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const readStr = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const writeStr = (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } };
// the browser storage of the plugin days, moved once
function migrate() {
  for (const [o, n] of [['ebw-plugins-disabled', DISABLED_KEY], ['ebw-plugins-user', USER_KEY]]) {
    try { const v = localStorage.getItem(o); if (v != null && localStorage.getItem(n) == null) localStorage.setItem(n, v); localStorage.removeItem(o); } catch { /* blocked */ }
  }
}
export const moduleLabel = (d) => d?.label || d?.tab?.label || d?.name || d?.id || '?';
const BUILT_IN = 'built in';

// el: the Modules tab's parts in the page {select, info, panes, empty}
export function createModuleHost(app, ui, el) {
  migrate();
  const modules = [];          // { def, origin, enabled, error, inst, pane, builtin (the built-in def a file replaced) }
  const disabled = new Set(readJSON(DISABLED_KEY, []));
  let selected = readStr(SELECTED_KEY), mounted = false, lastRegister = null;
  const listeners = [];
  const notify = () => { renderBar(); listeners.forEach((f) => f()); };

  // the API a module sees (one per module: its data slot, its place in the Modules tab)
  function apiFor(m) {
    const key = m.def.projectKey || m.def.id;
    return Object.freeze({
      apiVersion: MODULE_API,
      module: { id: m.def.id, name: m.def.name, version: m.def.version },
      // state
      project: () => app.project,
      library: () => app.project.library,
      writing: () => app.project.writing,
      data: () => { app.project.settings ??= {}; return (app.project.settings[key] ??= {}); },
      version: () => app.version,
      nominalDose: () => app.nominalDose(),
      isActive: () => app.tab === 'modules' && selected === m.def.id && !!m.inst,
      markDirty: () => app.markDirty(),
      showTab: (id) => app.showTab(id),
      showModule: (id) => host.showModule(id),
      // actions of the Workbench a module may trigger
      exportGds: () => document.getElementById('btnExportGds')?.click(),
      // Fab Studio's device: {state (voxel grid), flow, recipe, name, version}; {peek: true} skips copying the grid
      fabSnapshot: (o) => app.fabSnapshot?.(o) ?? null,
      // the Workbench's UI kit, so a module looks like the rest
      ui,
    });
  }

  function validate(d) {
    if (!d || typeof d !== 'object') return 'not a module definition';
    if (!/^[a-z][a-z0-9-]*$/.test(d.id || '')) return 'id must be lower case letters, digits and dashes';
    if (d.apiVersion !== MODULE_API) return `written for module API ${d.apiVersion}, this Workbench has API ${MODULE_API}`;
    if (!d.label && !d.tab?.label && !d.name) return 'label missing';
    if (typeof d.mount !== 'function') return 'mount(host, root) missing';
    return null;
  }
  function register(def, origin = BUILT_IN) {
    const err = validate(def);
    const prev = modules.find((q) => q.def.id === def?.id);
    if (prev) {
      // a file replaces a built-in module of the same id; anything else is a duplicate
      if (!err && prev.origin === BUILT_IN && origin !== BUILT_IN) {
        unmountOne(prev);
        Object.assign(prev, { builtin: prev.def, def, origin, error: null, inst: null });
        if (mounted) mountOne(prev);
        notify();
        return (lastRegister = { ok: true, id: def.id, replaced: true });
      }
      console.warn(`module ${def.id}: already loaded (${prev.origin}); the copy from ${origin} is ignored`);
      return (lastRegister = { ok: false, error: `${def.id} is already loaded (${prev.origin})` });
    }
    const m = { def, origin, enabled: !disabled.has(def?.id), error: err, inst: null, pane: null, builtin: null };
    modules.push(m);
    if (err) { console.warn(`module ${def?.id || '?'}: ${err}`); return (lastRegister = { ok: false, error: err }); }
    if (mounted) mountOne(m);
    notify();
    return (lastRegister = { ok: true, id: def.id });
  }
  function mountOne(m) {
    if (m.error || !m.enabled || m.inst) return;
    const d = m.def;
    try {
      if (d.css) { const s = document.createElement('style'); s.dataset.module = d.id; s.textContent = d.css; document.head.appendChild(s); }
      const pane = document.createElement('div');
      pane.className = 'module-pane'; pane.id = 'module-' + d.id; pane.dataset.module = d.id; pane.hidden = true;
      el.panes.appendChild(pane);
      m.pane = pane;
      m.inst = d.mount(apiFor(m), pane) || {};
    } catch (e) { m.error = 'mount failed: ' + (e.message || e); m.pane?.remove(); m.pane = null; m.inst = null; console.error(`module ${d.id}:`, e); }
  }
  function unmountOne(m) {
    m.pane?.remove(); document.querySelector(`style[data-module="${m.def.id}"]`)?.remove();
    m.inst = null; m.pane = null;
  }
  const active = () => modules.filter((m) => m.inst);
  const current = () => active().find((m) => m.def.id === selected) || active()[0] || null;

  // the bar at the top of the Modules tab: the dropdown (grouped by kind) and a line about the module
  function renderBar() {
    if (!el) return;
    const list = active(), cur = current();
    el.empty.hidden = list.length > 0;
    el.select.disabled = !list.length;
    const groups = new Map();
    for (const m of list) { const k = MODULE_KINDS[m.def.kind] ? m.def.kind : 'other'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    const order = [...Object.keys(MODULE_KINDS), 'other'].filter((k) => groups.has(k));
    const opt = (m) => `<option value="${ui.esc(m.def.id)}">${ui.esc(moduleLabel(m.def))}</option>`;
    el.select.innerHTML = order.length > 1 || (order[0] && order[0] !== 'other')
      ? order.map((k) => `<optgroup label="${ui.esc(MODULE_KINDS[k] || 'Other')}">${groups.get(k).map(opt).join('')}</optgroup>`).join('')
      : list.map(opt).join('');
    if (cur) el.select.value = cur.def.id;
    const d = cur?.def;
    el.info.innerHTML = d ? `${ui.esc(d.title || d.description || '')}<span class="module-ver">${ui.esc(d.version || '')}${cur.origin === BUILT_IN ? '' : ` · ${ui.esc(cur.origin)}`}</span>` : '';
    for (const m of list) m.pane.hidden = m !== cur;
  }
  function select(id) {
    const m = active().find((q) => q.def.id === id);
    if (!m) return false;
    selected = id; writeStr(SELECTED_KEY, id);
    renderBar();
    if (app.tab === 'modules') try { m.inst.show?.(); } catch (e) { console.error(e); }
    return true;
  }
  el?.select.addEventListener('change', () => select(el.select.value));

  const host = {
    register,
    mountAll() { mounted = true; for (const m of modules) mountOne(m); notify(); },
    list: () => modules.map((m) => ({ id: m.def?.id, name: m.def?.name || m.def?.id, label: moduleLabel(m.def), version: m.def?.version || '', kind: m.def?.kind || '', description: m.def?.description || '', origin: m.origin, enabled: m.enabled, error: m.error, active: !!m.inst, replaces: !!m.builtin })),
    active: () => active().map((m) => m.def.id),
    selected: () => current()?.def.id || null,
    // the Modules tab became visible (main.js showTab)
    show() { renderBar(); const m = current(); if (m) { selected = m.def.id; try { m.inst.show?.(); } catch (e) { console.error(e); } } },
    select,
    showModule(id) { if (!active().some((m) => m.def.id === id)) return false; selected = id; writeStr(SELECTED_KEY, id); app.showTab('modules'); return true; },
    // a module by its id or by a tab id it had before the Modules tab (saved sessions)
    find: (id) => active().find((m) => m.def.id === id || m.def.tab?.id === id || (m.def.oldTabs || []).includes(id))?.def.id || null,
    resetAll() { for (const m of active()) try { m.inst.reset?.(); } catch (e) { console.error(e); } },
    instance: (id) => modules.find((m) => m.def.id === id)?.inst || null,
    // contributions the rest of the Workbench offers
    tutorials: () => active().flatMap((m) => (m.def.tutorials || []).map((t) => ({ ...t, title: `${moduleLabel(m.def)} · ${t.title}`, module: 'modules', from: m.def.id }))),
    doseTargets: () => active().flatMap((m) => (m.def.doseTargets || []).map((t) => ({ ...t, run: (dose) => t.apply(apiFor(m), dose) }))),
    setEnabled(id, on) {
      const m = modules.find((q) => q.def.id === id); if (!m) return;
      m.enabled = on;
      if (on) disabled.delete(id); else disabled.add(id);
      writeJSON(DISABLED_KEY, [...disabled]);
      if (on) mountOne(m); else unmountOne(m);
      notify();
      if (app.tab === 'modules') host.show();
    },
    onChange: (f) => listeners.push(f),
    // run-time modules: a file's text, kept in this browser (Standard) and run now
    loadCode(code, fileName, { keep = true } = {}) {
      const before = modules.length; lastRegister = null;
      try { runModuleCode(code); } catch (e) { return { ok: false, error: 'the file did not run: ' + (e.message || e) }; }
      if (!lastRegister) return { ok: false, error: 'the file did not register a module' };
      if (!lastRegister.ok) { for (const m of modules.slice(before)) if (m.error) modules.splice(modules.indexOf(m), 1); notify(); return lastRegister; }
      const r = lastRegister, m = modules.find((q) => q.def.id === r.id);
      m.origin = `file ${fileName}`; renderBar();
      if (keep) { const u = readJSON(USER_KEY, {}); u[r.id] = { name: fileName, code }; if (!writeJSON(USER_KEY, u)) return { ...r, warning: 'loaded, but too large to keep in this browser: load it again next time' }; }
      return r;
    },
    // forget a module loaded by hand; a built-in copy it replaced comes back
    forget(id) {
      const u = readJSON(USER_KEY, {}); delete u[id]; writeJSON(USER_KEY, u);
      const m = modules.find((q) => q.def.id === id); if (!m) return;
      unmountOne(m);
      if (m.builtin) { Object.assign(m, { def: m.builtin, builtin: null, origin: BUILT_IN, error: null }); if (mounted) mountOne(m); }
      else modules.splice(modules.indexOf(m), 1);
      notify();
    },
    loadKept() {
      const u = readJSON(USER_KEY, {});
      for (const [id, f] of Object.entries(u)) {
        lastRegister = null;
        try { runModuleCode(f.code); } catch (e) { console.warn(`kept module ${id}:`, e); continue; }
        const m = lastRegister?.ok && modules.find((q) => q.def.id === lastRegister.id);
        if (m) m.origin = `file ${f.name}`;
      }
      renderBar();
    },
    // Pro: the backend lists modules/*.js beside the page
    async loadFromFolder() {
      try {
        const r = await fetch('/api/ebw/modules', { cache: 'no-store' }); if (!r.ok) return 0;
        const { files } = await r.json(); let n = 0;
        for (const f of files || []) {
          const code = await (await fetch('/' + f.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' })).text();
          lastRegister = null;
          try { runModuleCode(code); } catch (e) { console.warn(`module file ${f}:`, e); continue; }
          const m = lastRegister?.ok && modules.find((q) => q.def.id === lastRegister.id);
          if (m) { m.origin = `Pro folder ${f}`; n++; }
        }
        renderBar();
        if (n && app.tab === 'modules') host.show();
        return n;
      } catch { return 0; }
    },
  };
  return host;
}

// A module file registers itself through globalThis.EBLWorkbench.registerModule (set by main.js). It
// runs as a classic script would: one IIFE, no imports at run time.
function runModuleCode(code) { (0, eval)(code); }   // eslint-disable-line no-eval

// the global entry module files call; files that ran before the Workbench queue themselves
export function installGlobalRegistry(host) {
  const queued = [globalThis.EBLWorkbenchModules, globalThis.EBLWorkbenchPlugins].flatMap((q) => (Array.isArray(q) ? q : []));
  const registerModule = (def) => host.register(def, 'script');
  globalThis.EBLWorkbench = Object.freeze({ apiVersion: MODULE_API, registerModule, registerPlugin: registerModule });
  for (const def of queued) registerModule(def);
  globalThis.EBLWorkbenchModules = globalThis.EBLWorkbenchPlugins = { push: registerModule };
}
