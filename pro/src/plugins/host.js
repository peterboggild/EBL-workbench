// Plugins: machine- and application-specific modules (DESIGN.md §12).
//
// A plugin is one object (its definition) that the Workbench mounts as a tab of its own. It sees the
// Workbench only through the host API below, so it can be built into the page (the built-in plugins
// listed in source/plugins.json, bundled by build.js) or loaded at run time as one .js file:
//   - Standard (file://): ⚙ Settings → Plugins → Load plugin file…  (kept in this browser)
//   - Pro: every *.js file in the plugins/ folder beside the page is loaded at start
// A plugin file built by `node build.js --plugin <id>` registers itself with
//   globalThis.EBLWorkbench.registerPlugin(def)        (or queues itself in globalThis.EBLWorkbenchPlugins)
//
// Definition (API version 1):
//   id          unique, lower case ('jeol9500')
//   apiVersion  1
//   name, version, kind ('machine' | 'process' | 'analysis'), description, author
//   tab         { id, label, title }    the tab's button; machine tabs are amber and come after the general tabs
//   css         optional style text, added once
//   projectKey  where the plugin's saved settings live: project.settings[projectKey] (kept in the project file
//               even when the plugin is missing, so nothing is lost by opening a project elsewhere)
//   tutorials   optional [{ id, title, blurb, warn }] → videos tutorial/videos/<id>.mp4
//   doseTargets optional [{ label, title, apply(host, doseUCcm2) → message }]  offered by the Analysis tab
//   mount(host, root) → { show(), reset(), ... }   builds the tab inside root (a <section>)
// Host API: project() library() writing() data() version() nominalDose() isActive() markDirty() showTab()
//   exportGds() fabSnapshot({peek}) and ui {$, esc, toast, download, pickFile, openModal, numField, readNum}

export const PLUGIN_API = 1;
const DISABLED_KEY = 'ebw-plugins-disabled';
const USER_KEY = 'ebw-plugins-user';

const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export function createPluginHost(app, ui) {
  const plugins = [];          // { def, origin, enabled, error, inst, root }
  const disabled = new Set(readJSON(DISABLED_KEY, []));
  let mounted = false, lastRegister = null;
  const listeners = [];

  // the API a plugin sees (one per plugin: its data slot and its tab)
  function apiFor(p) {
    const key = p.def.projectKey || p.def.id;
    return Object.freeze({
      apiVersion: PLUGIN_API,
      plugin: { id: p.def.id, name: p.def.name, version: p.def.version },
      // state
      project: () => app.project,
      library: () => app.project.library,
      writing: () => app.project.writing,
      data: () => { app.project.settings ??= {}; return (app.project.settings[key] ??= {}); },
      version: () => app.version,
      nominalDose: () => app.nominalDose(),
      isActive: () => app.isTabActive(p.def.tab.id),
      markDirty: () => app.markDirty(),
      showTab: (id) => app.showTab(id),
      // actions of the Workbench a plugin may trigger
      exportGds: () => document.getElementById('btnExportGds')?.click(),
      // Fab Studio's device: {state (voxel grid), flow, recipe, name, version}; {peek: true} skips copying the grid
      fabSnapshot: (o) => app.fabSnapshot?.(o) ?? null,
      // the Workbench's UI kit, so a plugin looks like the rest
      ui,
    });
  }

  function register(def, origin = 'built in') {
    const err = validate(def);
    const prev = plugins.find((q) => q.def.id === def?.id);
    if (prev) { console.warn(`plugin ${def.id}: already loaded (${prev.origin}); the copy from ${origin} is ignored`); return (lastRegister = { ok: false, error: `${def.id} is already loaded (${prev.origin})` }); }
    const p = { def, origin, enabled: !disabled.has(def?.id), error: err, inst: null, root: null };
    plugins.push(p);
    if (err) { console.warn(`plugin ${def?.id || '?'}: ${err}`); return { ok: false, error: err }; }
    if (mounted) mountOne(p);
    listeners.forEach((f) => f());
    return { ok: true };
  }
  function validate(d) {
    if (!d || typeof d !== 'object') return 'not a plugin definition';
    if (!/^[a-z][a-z0-9-]*$/.test(d.id || '')) return 'id must be lower case letters, digits and dashes';
    if (d.apiVersion !== PLUGIN_API) return `written for plugin API ${d.apiVersion}, this Workbench has API ${PLUGIN_API}`;
    if (!d.tab || !/^[a-z][a-z0-9-]*$/.test(d.tab.id || '') || !d.tab.label) return 'tab {id, label} missing';
    if (typeof d.mount !== 'function') return 'mount(host, root) missing';
    if (document.querySelector(`#tabs button[data-tab="${d.tab.id}"]`) && !plugins.some((q) => q.inst && q.def.tab.id === d.tab.id)) return `tab id "${d.tab.id}" is taken`;
    return null;
  }
  function mountOne(p) {
    if (p.error || !p.enabled || p.inst) return;
    const d = p.def;
    try {
      if (d.css) { const s = document.createElement('style'); s.dataset.plugin = d.id; s.textContent = d.css; document.head.appendChild(s); }
      const btn = document.createElement('button');
      btn.dataset.tab = d.tab.id; btn.dataset.plugin = d.id;
      if (d.kind === 'machine') btn.className = 'machine';
      btn.title = d.tab.title || d.name || d.tab.label; btn.textContent = d.tab.label;
      const tabs = document.getElementById('tabs');
      // machine tabs after the general ones (Peter: general tabs, Analysis, then machine tabs); others before Analysis
      const an = tabs.querySelector('button[data-tab="analysis"]');
      if (d.kind !== 'machine' && an) an.before(btn); else tabs.appendChild(btn);
      const root = document.createElement('section'); root.className = 'tab'; root.id = 'tab-' + d.tab.id;
      const all = document.querySelectorAll('section.tab'); all[all.length - 1].after(root);
      p.root = root;
      p.inst = d.mount(apiFor(p), root) || {};
    } catch (e) { p.error = 'mount failed: ' + (e.message || e); console.error(`plugin ${d.id}:`, e); }
  }
  function unmountOne(p) {
    document.querySelector(`#tabs button[data-plugin="${p.def.id}"]`)?.remove();
    document.querySelector(`.tut-t[data-module="${p.def.tab.id}"]`)?.remove();
    p.root?.remove(); document.querySelector(`style[data-plugin="${p.def.id}"]`)?.remove();
    p.inst = null; p.root = null;
    if (app.tab === p.def.tab.id) app.showTab('layout');
  }

  return {
    register,
    mountAll() { mounted = true; for (const p of plugins) mountOne(p); },
    list: () => plugins.map((p) => ({ id: p.def?.id, name: p.def?.name || p.def?.id, version: p.def?.version || '', kind: p.def?.kind || '', description: p.def?.description || '', origin: p.origin, enabled: p.enabled, error: p.error, active: !!p.inst })),
    active: () => plugins.filter((p) => p.inst),
    byTab: (tabId) => plugins.find((p) => p.inst && p.def.tab.id === tabId),
    show(tabId) { const p = this.byTab(tabId); try { p?.inst.show?.(); } catch (e) { console.error(e); } },
    resetAll() { for (const p of plugins) if (p.inst) try { p.inst.reset?.(); } catch (e) { console.error(e); } },
    instance: (id) => plugins.find((p) => p.def.id === id)?.inst || null,
    // contributions the rest of the Workbench offers
    tutorials: () => plugins.filter((p) => p.inst).flatMap((p) => (p.def.tutorials || []).map((t) => ({ ...t, module: p.def.tab.id, plugin: p.def.id }))),
    doseTargets: () => plugins.filter((p) => p.inst).flatMap((p) => (p.def.doseTargets || []).map((t) => ({ ...t, run: (dose) => t.apply(apiFor(p), dose) }))),
    setEnabled(id, on) {
      const p = plugins.find((q) => q.def.id === id); if (!p) return;
      p.enabled = on;
      if (on) disabled.delete(id); else disabled.add(id);
      writeJSON(DISABLED_KEY, [...disabled]);
      if (on) mountOne(p); else unmountOne(p);
      listeners.forEach((f) => f());
    },
    onChange: (f) => listeners.push(f),
    // run-time plugins: a file's text, kept in this browser (Standard) and run now
    loadCode(code, fileName, { keep = true } = {}) {
      const before = plugins.length; lastRegister = null;
      try { runPluginCode(code); } catch (e) { return { ok: false, error: 'the file did not run: ' + (e.message || e) }; }
      const added = plugins.slice(before);
      if (!added.length) return lastRegister || { ok: false, error: 'the file did not register a plugin' };
      const p = added[added.length - 1];
      p.origin = `file ${fileName}`;
      if (p.error) { plugins.splice(plugins.indexOf(p), 1); return { ok: false, error: p.error }; }
      if (keep) { const u = readJSON(USER_KEY, {}); u[p.def.id] = { name: fileName, code }; if (!writeJSON(USER_KEY, u)) return { ok: true, id: p.def.id, warning: 'loaded, but too large to keep in this browser: load it again next time' }; }
      return { ok: true, id: p.def.id };
    },
    forget(id) { const u = readJSON(USER_KEY, {}); delete u[id]; writeJSON(USER_KEY, u); const p = plugins.find((q) => q.def.id === id); if (p) { unmountOne(p); plugins.splice(plugins.indexOf(p), 1); } listeners.forEach((f) => f()); },
    loadKept() { const u = readJSON(USER_KEY, {}); for (const [id, f] of Object.entries(u)) { const before = plugins.length; try { runPluginCode(f.code); } catch (e) { console.warn(`kept plugin ${id}:`, e); } for (const p of plugins.slice(before)) p.origin = `file ${f.name}`; } },
    // Pro: the backend lists plugins/*.js beside the page
    async loadFromFolder() {
      try {
        const r = await fetch('/api/ebw/plugins', { cache: 'no-store' }); if (!r.ok) return 0;
        const { files } = await r.json(); let n = 0;
        for (const f of files || []) {
          const code = await (await fetch('/' + f.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' })).text();
          const before = plugins.length;
          try { runPluginCode(code); } catch (e) { console.warn(`plugin file ${f}:`, e); continue; }
          for (const p of plugins.slice(before)) { p.origin = `Pro folder ${f}`; n++; }
        }
        return n;
      } catch { return 0; }
    },
  };
}

// A plugin file registers itself through globalThis.EBLWorkbench.registerPlugin (set by main.js). It runs
// as a classic script would: one IIFE, no imports at run time.
function runPluginCode(code) { (0, eval)(code); }   // eslint-disable-line no-eval

// the global entry plugin files call; plugins that ran before the Workbench queue themselves
export function installGlobalRegistry(host) {
  const queued = Array.isArray(globalThis.EBLWorkbenchPlugins) ? globalThis.EBLWorkbenchPlugins : [];
  globalThis.EBLWorkbench = Object.freeze({ apiVersion: PLUGIN_API, registerPlugin: (def) => host.register(def, 'script') });
  for (const def of queued) host.register(def, 'script');
  globalThis.EBLWorkbenchPlugins = { push: (def) => host.register(def, 'script') };
}
