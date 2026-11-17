// The page of 2D FET as one string each for the style and the markup, so the same app can be
// mounted on its own page (standalone.js) or inside a shadow root in EBL Workbench's Modules tab (module.js).
// Every size is in var(--r), the stage's unit, which fit() sets from the space the stage gets.

export const SHELL_CSS = `
  /* The app is a 16:9 stage that fills the window (letterboxed); every size is in rem, and the rem
     follows the stage width, so the layout is the same on any screen. Panels scroll inside. */
  :host, #stageWrap { --fg:#111; --muted:#667; --border:#dde1e7; --bg:#f4f5f7; --panel:#fff; --accent:#0a66ff;
          --S:#dc2626; --D:#2563eb; --V1:#16a34a; --V2:#d97706; --ok:#15803d; --warn:#b45309; --fail:#dc2626; }
  * { box-sizing:border-box; }
  button, input, select { font:inherit; }
  /* the stage: 16:9, sized by shell.js to its container (the window, or the Workbench tab); --r is the unit */
  #stage { --r:13.4px; width:1600px; height:900px; background:var(--bg); display:grid; grid-template-rows:calc(3*var(--r)) minmax(0,1fr); overflow:hidden; position:relative;
           color:var(--fg); font:calc(1*var(--r))/1.42 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; text-align:left; }
  #stage *, #stage *::before, #stage *::after { box-sizing:border-box; }

  /* app bar */
  .appbar { display:flex; align-items:center; gap:calc(1.2*var(--r)); padding:0 calc(1.1*var(--r)); background:#111; color:#fff; }
  .brand { font-weight:650; font-size:calc(1.15*var(--r)); white-space:nowrap; cursor:pointer; }
  .brand small { font-weight:400; color:#9aa; margin-left:calc(.4*var(--r)); font-size:calc(.85*var(--r)); }
  .appbar .file { color:#9aa; font-size:calc(.85*var(--r)); max-width:calc(24*var(--r)); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .appbar .sp { margin-left:auto; }
  .appbar .btn { background:#222; color:#eee; border-color:#333; }
  .appbar .btn:hover { background:#333; }
  .appbar select.btn { padding:calc(.3*var(--r)) calc(.5*var(--r)); }

  /* the three columns: operation | measurement | physics */
  .main { display:grid; grid-template-columns:calc(23*var(--r)) minmax(0,1fr) calc(23*var(--r)); gap:calc(.7*var(--r)); padding:calc(.7*var(--r)); min-height:0; }
  .col { min-height:0; overflow-y:auto; overflow-x:hidden; padding-right:calc(.2*var(--r)); scrollbar-width:thin; }
  .col::-webkit-scrollbar { width:calc(.5*var(--r)); } .col::-webkit-scrollbar-thumb { background:#c9cdd4; border-radius:calc(.3*var(--r)); }
  .colhead { font-size:calc(.78*var(--r)); letter-spacing:.08em; text-transform:uppercase; color:#8a8f99; font-weight:650; margin:calc(.1*var(--r)) calc(.2*var(--r)) calc(.45*var(--r)); display:flex; align-items:center; gap:calc(.4*var(--r)); }
  .center { display:grid; grid-template-rows:minmax(0,1.12fr) minmax(0,1fr); gap:calc(.7*var(--r)); min-height:0; min-width:0; }
  .plots { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:calc(.7*var(--r)); min-height:0; }

  .panel { border:1px solid var(--border); border-radius:calc(.85*var(--r)); background:var(--panel); }
  .card { border:1px solid var(--border); border-radius:calc(.85*var(--r)); background:var(--panel); padding:calc(.75*var(--r)) calc(.8*var(--r)); margin-bottom:calc(.6*var(--r)); }
  .card.off { opacity:.5; }
  .card h3 { margin:0 0 calc(.5*var(--r)); font-size:calc(1*var(--r)); display:flex; align-items:center; gap:calc(.45*var(--r)); }
  .num { display:inline-flex; align-items:center; justify-content:center; width:calc(1.45*var(--r)); height:calc(1.45*var(--r)); border-radius:50%; background:#111; color:#fff; font-size:calc(.8*var(--r)); font-weight:700; flex:none; }
  .card.done .num { background:var(--ok); }
  .viewpanel { display:grid; grid-template-rows:auto minmax(0,1fr); min-height:0; min-width:0; overflow:hidden; }
  .vhead { display:flex; align-items:center; gap:calc(.5*var(--r)); padding:calc(.45*var(--r)) calc(.6*var(--r)); border-bottom:1px solid var(--border); flex-wrap:nowrap; min-width:0; }
  .vhead .title { font-weight:650; white-space:nowrap; }
  .vbody { position:relative; min-height:0; }
  .vbody canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
  .seg { display:inline-flex; border:1px solid #ccd; border-radius:calc(.55*var(--r)); overflow:hidden; }
  .seg button { border:0; background:#fff; padding:calc(.22*var(--r)) calc(.6*var(--r)); cursor:pointer; color:#333; font-size:calc(.88*var(--r)); white-space:nowrap; }
  .seg button + button { border-left:1px solid #e2e4ea; }
  .seg button.on { background:#111; color:#fff; }
  .seg button:disabled { color:#bbb; cursor:default; }
  .grow { flex:1; min-width:0; }

  .row { display:flex; gap:calc(.5*var(--r)); align-items:center; flex-wrap:wrap; }
  .btn { border:1px solid #ccc; background:#fff; color:#000; padding:calc(.3*var(--r)) calc(.7*var(--r)); border-radius:calc(.55*var(--r)); cursor:pointer; white-space:nowrap; }
  .btn:hover { background:#f3f3f3; }
  .btn:disabled { opacity:.4; cursor:default; }
  .btn.primary { background:#000; color:#fff; border-color:#000; } .btn.primary:hover { background:#333; }
  .btn.small { padding:calc(.1*var(--r)) calc(.5*var(--r)); font-size:calc(.82*var(--r)); }
  .btn.go { background:var(--ok); color:#fff; border-color:var(--ok); }
  .btn.undo { background:#fff7e6; border-color:#e0a030; color:#7a4a00; }
  .label { font-size:calc(.8*var(--r)); color:var(--muted); margin-bottom:calc(.1*var(--r)); display:flex; align-items:center; gap:calc(.25*var(--r)); }
  .field { width:100%; border:1px solid #ccc; border-radius:calc(.5*var(--r)); padding:calc(.25*var(--r)) calc(.45*var(--r)); background:#fff; }
  select.field { padding:calc(.22*var(--r)) calc(.3*var(--r)); }
  .two { display:grid; grid-template-columns:1fr 1fr; gap:calc(.45*var(--r)); }
  .three { display:grid; grid-template-columns:1fr 1fr 1fr; gap:calc(.45*var(--r)); }
  .hint { font-size:calc(.8*var(--r)); color:#6b7280; }
  .hint b { color:#374151; }
  .sep { height:1px; background:#eef0f3; margin:calc(.55*var(--r)) 0; }
  .q { display:inline-flex; align-items:center; justify-content:center; width:calc(1.05*var(--r)); height:calc(1.05*var(--r)); border-radius:50%;
       border:1px solid #bbb; color:#555; background:#fafafa; font-size:calc(.7*var(--r)); font-weight:700; cursor:help; user-select:none; flex:none; }
  .q:hover { background:#000; color:#fff; border-color:#000; }
  #tip { position:fixed; z-index:9000; display:none; max-width:calc(26*var(--r)); background:#111; color:#fff; border-radius:calc(.55*var(--r));
         padding:calc(.6*var(--r)) calc(.75*var(--r)); font-size:calc(.85*var(--r)); line-height:1.4; box-shadow:0 6px 24px rgba(0,0,0,.28); pointer-events:none; }
  #tip b { color:#8fd; }

  /* checks */
  .checks { display:flex; flex-direction:column; gap:calc(.3*var(--r)); margin-top:calc(.4*var(--r)); }
  .chk { display:grid; grid-template-columns:calc(1.2*var(--r)) 1fr; gap:calc(.35*var(--r)); font-size:calc(.83*var(--r)); line-height:1.35; }
  .chk .ic { font-weight:800; text-align:center; }
  .chk.ok .ic { color:var(--ok); } .chk.warn .ic { color:var(--warn); } .chk.fail .ic { color:var(--fail); }
  .chk b { font-weight:650; }
  .drop { border:1.5px dashed #c5cad3; border-radius:calc(.6*var(--r)); padding:calc(.45*var(--r)); text-align:center; font-size:calc(.82*var(--r)); color:#6b7280; margin-top:calc(.45*var(--r)); }
  .drop.hot { border-color:var(--accent); background:#eef4ff; color:#123; }
  .flowlist { font-size:calc(.8*var(--r)); color:#444; margin:calc(.35*var(--r)) 0 0; padding:0; list-style:none; max-height:calc(7.5*var(--r)); overflow:auto; border:1px solid #eef0f3; border-radius:calc(.5*var(--r)); }
  .flowlist li { padding:calc(.12*var(--r)) calc(.45*var(--r)); border-bottom:1px solid #f3f4f6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .flowlist li:last-child { border-bottom:0; }
  .flowlist li.bad { color:var(--fail); }
  .chip { display:flex; align-items:center; gap:calc(.5*var(--r)); margin-top:calc(.5*var(--r)); padding:calc(.35*var(--r)) calc(.5*var(--r)); background:#f6f7f9; border-radius:calc(.55*var(--r)); font-size:calc(.85*var(--r)); }
  .chiplist { margin-top:calc(.3*var(--r)); display:flex; flex-direction:column; gap:calc(.15*var(--r)); max-height:calc(7.5*var(--r)); overflow:auto; }
  .chipitem { display:grid; grid-template-columns:auto 1fr auto; gap:calc(.4*var(--r)); align-items:center; font-size:calc(.8*var(--r)); padding:calc(.12*var(--r)) calc(.4*var(--r)); border:1px solid var(--border); border-radius:calc(.4*var(--r)); cursor:pointer; background:#fff; }
  .chipitem:hover { border-color:#888; }
  .chipitem.on { border-color:#111; background:#f3f4f6; font-weight:600; cursor:default; }
  .chipitem .dot { width:calc(.55*var(--r)); height:calc(.55*var(--r)); border-radius:50%; background:#10b981; }
  .chipitem .dot.soft { background:#f59e0b; } .chipitem .dot.hard { background:#dc2626; }
  .bdstate { font-size:calc(.75*var(--r)); font-weight:650; border-radius:calc(.6*var(--r)); padding:calc(.05*var(--r)) calc(.45*var(--r)); white-space:nowrap; }
  .bdstate.intact { background:#ecfdf5; color:#047857; } .bdstate.soft { background:#fff7ed; color:#c2410c; } .bdstate.hard { background:#fef2f2; color:#b91c1c; }
  .chip code { font:600 calc(.9*var(--r)) ui-monospace,Consolas,monospace; background:#fff; border:1px solid #dde; border-radius:calc(.35*var(--r)); padding:0 calc(.35*var(--r)); }

  /* probes */
  .probes { display:grid; grid-template-columns:auto 1fr auto; gap:calc(.3*var(--r)) calc(.45*var(--r)); align-items:center; font-size:calc(.85*var(--r)); }
  .ptag { display:inline-flex; align-items:center; justify-content:center; min-width:calc(2.1*var(--r)); height:calc(1.5*var(--r)); border-radius:calc(.75*var(--r)); color:#fff; font-weight:700; font-size:calc(.8*var(--r)); padding:0 calc(.4*var(--r)); }
  .ptag.S { background:var(--S); } .ptag.D { background:var(--D); } .ptag.V1 { background:var(--V1); } .ptag.V2 { background:var(--V2); }
  .pinfo { color:#444; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .pinfo.none { color:#9aa; }
  .btn.place.on { background:#111; color:#fff; border-color:#111; }
  .note { font-size:calc(.8*var(--r)); border-radius:calc(.5*var(--r)); padding:calc(.35*var(--r)) calc(.5*var(--r)); margin-top:calc(.45*var(--r)); }
  .note.info { background:#eef4ff; color:#1e3a8a; } .note.warn { background:#fff7ed; color:#9a3412; } .note.fail { background:#fef2f2; color:#991b1b; }

  /* measure */
  .progress { height:calc(.45*var(--r)); background:#eef0f3; border-radius:calc(.3*var(--r)); overflow:hidden; margin-top:calc(.45*var(--r)); }
  .progress > div { height:100%; width:0; background:var(--accent); transition:width .1s; }
  .runs { margin-top:calc(.5*var(--r)); display:flex; flex-direction:column; gap:calc(.25*var(--r)); }
  .run { display:grid; grid-template-columns:auto 1fr auto auto; gap:calc(.4*var(--r)); align-items:center; font-size:calc(.82*var(--r)); padding:calc(.2*var(--r)) calc(.35*var(--r)); border:1px solid #eef0f3; border-radius:calc(.45*var(--r)); }
  .run .sw { width:calc(.9*var(--r)); height:calc(.9*var(--r)); border-radius:calc(.2*var(--r)); }
  .run .x { cursor:pointer; color:#999; padding:0 calc(.25*var(--r)); } .run .x:hover { color:#000; }

  /* physics column */
  .readout { display:grid; grid-template-columns:auto 1fr; gap:calc(.15*var(--r)) calc(.7*var(--r)); font-size:calc(.88*var(--r)); align-items:baseline; }
  .readout .k { color:#6b7280; white-space:nowrap; }
  .readout .v { font:600 calc(.95*var(--r)) ui-monospace,Consolas,monospace; text-align:right; white-space:nowrap; }
  .readout .v.model { color:#5b21b6; }
  .eq { font-family:"Cambria Math","STIX Two Math","Times New Roman",serif; font-size:calc(1.02*var(--r)); background:#f8f9fb; border:1px solid #eef0f3; border-radius:calc(.5*var(--r)); padding:calc(.35*var(--r)) calc(.5*var(--r)); margin:calc(.3*var(--r)) 0; text-align:center; }
  .phys p { margin:calc(.25*var(--r)) 0; font-size:calc(.84*var(--r)); line-height:1.42; }
  .phys ul { margin:calc(.25*var(--r)) 0 calc(.25*var(--r)) calc(1.1*var(--r)); padding:0; font-size:calc(.82*var(--r)); }
  .phys li { margin:calc(.12*var(--r)) 0; }
  table.hid { width:100%; border-collapse:collapse; font-size:calc(.84*var(--r)); }
  table.hid td { padding:calc(.15*var(--r)) calc(.2*var(--r)); border-bottom:1px solid #f1f2f4; vertical-align:top; }
  table.hid td.v { text-align:right; font:600 calc(.88*var(--r)) ui-monospace,Consolas,monospace; white-space:nowrap; }
  table.hid td.v.locked { color:#b9bec7; letter-spacing:.15em; }
  .fold > summary { cursor:pointer; font-weight:650; list-style:none; display:flex; align-items:center; gap:calc(.4*var(--r)); }
  .fold > summary::before { content:'▸'; color:#999; font-size:calc(.8*var(--r)); }
  .fold[open] > summary::before { content:'▾'; }

  /* overlays on views */
  .vmsg { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; text-align:center; color:#6b7280; font-size:calc(.95*var(--r)); padding:calc(2*var(--r)); pointer-events:none; }
  .vmsg[hidden] { display:none; }
  .legendrow { flex:none; display:flex; gap:calc(.6*var(--r)); align-items:center; font-size:calc(.8*var(--r)); color:#444; flex-wrap:nowrap; overflow:hidden; white-space:nowrap; }
  .lg { display:inline-flex; align-items:center; gap:calc(.25*var(--r)); }
  .lg i { display:inline-block; width:calc(1.3*var(--r)); height:0; border-top:2px solid; }
  .lg i.dash { border-top-style:dashed; }

  /* modal */
  /* the dialogs, the toast and the tips lie outside the stage: they take its unit (fitStage sets --r on
     #stageWrap as well) and its font */
  #stageWrap { --r:13.4px; }
  .modal-back, #toast { color:var(--fg); font:calc(1*var(--r))/1.42 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; text-align:left; }
  .modal-back { position:fixed; inset:0; background:rgba(0,0,0,.35); z-index:9500; display:none; align-items:center; justify-content:center; }
  .modal-back.show { display:flex; }
  .modal { background:#fff; border-radius:calc(1*var(--r)); padding:calc(1.2*var(--r)) calc(1.4*var(--r)); width:min(calc(46*var(--r)), 94vw); max-height:86vh; overflow:auto; box-shadow:0 20px 60px rgba(0,0,0,.35); }
  .modal h2 { margin:0 0 calc(.6*var(--r)); font-size:calc(1.25*var(--r)); }
  .modal.wide { width:min(calc(60*var(--r)), 94vw); padding:calc(1.4*var(--r)) calc(2*var(--r)); }
  .modal.theory { font-size:calc(.98*var(--r)); }
  .modal.theory h2 { font-size:calc(1.5*var(--r)); }
  .modal.theory p, .modal.theory li { line-height:1.6; }
  .modal.theory ul { margin:calc(.3*var(--r)) 0 calc(.6*var(--r)); padding-left:calc(1.3*var(--r)); }
  .modal.theory .eq { font-size:calc(1.15*var(--r)); padding:calc(.6*var(--r)) calc(.8*var(--r)); margin:calc(.5*var(--r)) 0 calc(.7*var(--r)); }
  .thlead { color:#444; font-size:calc(1.02*var(--r)); }
  .thstep { display:flex; align-items:center; gap:calc(.55*var(--r)); margin:calc(1.5*var(--r)) 0 calc(.4*var(--r)); font-size:calc(1.12*var(--r)); padding-top:calc(.9*var(--r)); border-top:1px solid #e5e7eb; }
  .thnum { flex:none; display:inline-flex; align-items:center; justify-content:center; width:calc(1.6*var(--r)); height:calc(1.6*var(--r)); border-radius:50%; background:#111; color:#fff; font-size:calc(.9*var(--r)); font-weight:700; }
  .thfig { margin:calc(.6*var(--r)) 0 calc(.8*var(--r)); }
  .thfig svg { display:block; width:100%; height:auto; }
  .thfig figcaption { font-size:calc(.84*var(--r)); color:#555; line-height:1.45; margin-top:calc(.3*var(--r)); }
  .thnum-box { background:#f5f7ff; border:1px solid #dbe3ff; border-radius:calc(.5*var(--r)); padding:calc(.5*var(--r)) calc(.7*var(--r)); }
  .thsim { border:1px solid #c7d2fe; background:#f8f9ff; border-radius:calc(.7*var(--r)); padding:calc(.7*var(--r)) calc(.8*var(--r)); margin:calc(.8*var(--r)) 0 calc(1*var(--r)); }
  .thsim-h { font-weight:700; margin-bottom:calc(.45*var(--r)); } .thsim-h span { color:#4f46e5; }
  .thsim-ctl { display:flex; flex-wrap:wrap; align-items:center; gap:calc(.5*var(--r)) calc(1.2*var(--r)); margin-top:calc(.5*var(--r)); font-size:calc(.9*var(--r)); }
  .thsim-in { display:flex; align-items:center; gap:calc(.45*var(--r)); }
  .thsim-in input { width:calc(11*var(--r)); accent-color:#4f46e5; }
  .thsim-o { min-width:calc(4.5*var(--r)); font-variant-numeric:tabular-nums; color:#374151; }
  .thsim-r b { font-variant-numeric:tabular-nums; }
  .modal.theory .thsim-note { font-size:calc(.88*var(--r)); color:#444; margin:calc(.5*var(--r)) 0 0; line-height:1.5; }
  .theorybtn { width:100%; text-align:left; font-weight:600; margin-bottom:calc(.5*var(--r)); background:#f5f7ff; border-color:#c7d2fe; }
  .theorybtn:hover { background:#e9edff; }
  math { font-family:"Cambria Math","STIX Two Math","Latin Modern Math",math; }
  .eq math[display="block"] { margin:calc(.15*var(--r)) 0; }
  .modal h4 { margin:calc(1*var(--r)) 0 calc(.3*var(--r)); font-size:calc(.85*var(--r)); text-transform:uppercase; letter-spacing:.05em; color:#888; }
  .modal p { margin:calc(.3*var(--r)) 0 calc(.6*var(--r)); line-height:1.5; }
  .modal .check { display:flex; gap:calc(.5*var(--r)); align-items:flex-start; font-size:calc(.92*var(--r)); margin:calc(.4*var(--r)) 0; }
  .modal .check input { margin-top:calc(.25*var(--r)); }
  .modal .actions { display:flex; gap:calc(.5*var(--r)); justify-content:flex-end; margin-top:calc(1*var(--r)); }
  #toast { position:fixed; left:50%; bottom:calc(1.5*var(--r)); transform:translateX(-50%); z-index:9600; background:#111; color:#fff; padding:calc(.55*var(--r)) calc(.9*var(--r)); border-radius:calc(.7*var(--r)); font-size:calc(.9*var(--r)); display:none; max-width:80vw; box-shadow:0 8px 24px rgba(0,0,0,.25); }
  .busy { position:absolute; inset:0; background:rgba(244,245,247,.75); display:flex; align-items:center; justify-content:center; font-weight:600; z-index:40; }
  .busy[hidden] { display:none; }
`;

export const SHELL_HTML = `<div id="stageWrap"><div id="stage">
  <div class="appbar">
    <div class="brand" id="brand" title="About 2D FET">2D FET <small>transport lab</small></div>
    <div class="file" id="fileName">no device loaded</div>
    <div class="sp"></div>
    <button class="btn" id="btnFromFab" hidden title="Take the device from Fab Studio's current process flow (its own voxel grid)">⬇ From Fab Studio</button>
    <button class="btn" id="btnLoad" title="Load an EBL Workbench recipe (EBL_recipe.json)">Load recipe…</button>
    <select class="btn" id="exampleSel" title="Example devices" style="width:auto;max-width:calc(15*var(--r));"><option value="">Examples…</option></select>
    <button class="btn" id="btnExport" title="Export the measured curves as CSV">Export CSV</button>
    <button class="btn" id="btnSettings" title="Settings, including the teaching options">⚙ Settings</button>
    <button class="btn" id="btnHelp" title="How to use the app">?</button>
  </div>
  <div class="main">
    <!-- left: operation -->
    <div class="col" id="opsCol">
      <div class="colhead">Operation</div>
      <div class="card" id="card1">
        <h3><span class="num">1</span> Device <span class="q" data-tip="The app reads a recipe exported from <b>EBL Workbench → Fab Studio</b> (Download recipe, <code>EBL_recipe.json</code>) and replays it with the Workbench's own fab engine, voxel for voxel. It then looks at the result from above: where the graphene is, which metal electrodes touch it, and what lies between the graphene and the back gate.<br><br>The checks below say whether the device can work, and why not if it cannot.">?</span></h3>
        <div class="row"><button class="btn primary" id="btnLoad2">Load recipe…</button><span class="hint">or pick an example in the bar above</span></div>
        <div id="fabStale"></div>
        <div class="drop" id="drop">Drop an <b>EBL_recipe.json</b> here</div>
        <div id="devSummary" class="hint" style="margin-top:calc(.45*var(--r));"></div>
        <details class="fold" id="flowFold" style="margin-top:calc(.35*var(--r));"><summary class="hint">Process steps</summary><ul class="flowlist" id="flowList"></ul></details>
        <div class="checks" id="checks"></div>
        <div class="chip" id="chipRow" hidden>Chip <code id="chipCode" style="white-space:nowrap;">—</code><span class="q" data-tip="The device is the design your recipe makes; a <b>chip</b> is one copy of it. Every chip made with the same recipe comes out a little different: its doping, mobility, hysteresis and contact resistance vary from chip to chip, as in a real cleanroom. Now and then a contact comes out bad: poor (a high contact resistance), or not connected at all. Nothing tells you; you find out by measuring, for instance between different pairs of electrodes.<br><br><b>Build chip</b> makes the recipe once more and adds the new chip to the list below. Every chip keeps its own history (trapped charge, a broken gate dielectric) and its runs; click a chip in the list to put it back under the needles. The code names a chip; the same code always gives the same chip (Settings → chip code).">?</span><span class="bdstate intact" id="chipState"></span><span class="grow"></span><button class="btn small" id="btnRebuild" title="Make the recipe once more: one more chip, added to the list (a fresh chip with an intact gate dielectric; the earlier chips are kept)">＋ Build chip</button><button class="btn small" id="btnNewChip" title="Another chip from the same recipe (as Build chip)" hidden>New chip</button></div>
        <div class="chiplist" id="chipList" hidden></div>
      </div>

      <div class="card off" id="card2">
        <h3><span class="num">2</span> Wiring <span class="q" data-tip="Put the probe needles on the electrodes. <b>S</b> and <b>D</b> carry the current (source and drain of the source-measure unit). <b>V1</b> and <b>V2</b> are a voltmeter that draws no current.<br><br>Press a probe's <b>Place</b> button and click on an electrode in the device view, or drag a needle that is already down. A needle must land on metal.<br><br>With V1 and V2 on the same electrodes as S and D you measure the <b>two-probe</b> resistance, which includes the contacts. With V1 and V2 on separate electrodes along the channel you measure the <b>four-probe</b> resistance of the graphene between them.">?</span></h3>
        <div class="probes" id="probes"></div>
        <div class="row" style="margin-top:calc(.45*var(--r));"><button class="btn small" id="btnAutoWire">Suggest wiring</button><button class="btn small" id="btnClearWire">Lift all</button></div>
        <div id="wireNote"></div>
        <div class="sep"></div>
        <div class="two">
          <div><div class="label">Source <span class="q" data-tip="<b>Current source</b>: drive a fixed current between S and D and measure the voltage (usual for graphene and four-probe work; 10–100 nA keeps the bias small). <b>Voltage source</b>: hold V_SD fixed and measure the current — the way a transistor is measured, and the only sensible way for MoS₂, whose resistance changes by many decades (a current source would run into its compliance when the channel is off).<br><br><b>Compliance</b> is the limit the instrument will not exceed (the voltage in current mode, the current in voltage mode). When it is reached the reading is clipped and flagged.">?</span></div>
            <select class="field" id="biasMode"><option value="I">Current source I</option><option value="V">Voltage source V</option></select></div>
          <div><div class="label" id="biasLabel">Current (nA)</div><input class="field" id="biasVal" type="number" step="any" value="100"></div>
          <div><div class="label" id="compLabel">Compliance (V)</div><input class="field" id="compVal" type="number" step="any" value="2"></div>
          <div><div class="label">Gate <span class="q" data-tip="The gate voltage is applied to the conductor under the gate dielectric (the doped Si substrate, or a buried metal), with respect to the drain.">?</span></div><div class="hint" id="gateInfo" style="padding-top:calc(.2*var(--r));">—</div></div>
        </div>
      </div>

      <div class="card off" id="card3">
        <h3><span class="num">3</span> Gate sweep <span class="q" data-tip="A run sweeps the gate voltage from <b>Start</b> to <b>Stop</b> in steps and, as a loop, back again; that is one sweep. At each point the gate is held for the <b>dwell</b> time before the reading.<br><br>The dwell sets the sweep rate (step / dwell). Charge trapped near the graphene follows the gate with a delay of seconds, so the forward and backward sweeps differ: hysteresis. Slower sweeps, wider ranges and repeated sweeps change it.">?</span></h3>
        <div class="three">
          <div><div class="label">Start (V)</div><input class="field" id="swStart" type="number" step="any" value="-30"></div>
          <div><div class="label">Stop (V)</div><input class="field" id="swStop" type="number" step="any" value="30"></div>
          <div><div class="label">Step (V)</div><input class="field" id="swStep" type="number" step="any" min="0.01" value="0.5"></div>
          <div><div class="label">Dwell (s)</div><input class="field" id="swDwell" type="number" step="any" min="0.01" value="0.2"></div>
          <div><div class="label">Sweeps</div><input class="field" id="swN" type="number" step="1" min="1" max="50" value="2"></div>
          <div><div class="label">Hold first (s)</div><input class="field" id="swHold" type="number" step="any" min="0" value="5"></div>
        </div>
        <label class="row hint" style="margin-top:calc(.35*var(--r));"><input type="checkbox" id="swLoop" checked> Loop: each sweep goes there and back</label>
        <div id="swSummary" class="hint" style="margin-top:calc(.3*var(--r));"></div>
      </div>

      <div class="card off" id="card4">
        <h3><span class="num">4</span> Measure <span class="q" data-tip="<b>Run</b> starts the gate sweep. The simulation runs in simulated time: the dwell and hold times are seconds on the chip, and <b>Speed</b> sets how fast they pass on your screen.<br><br>Each run is kept and drawn in its own colour (forward sweeps solid, backward dashed). The chip remembers: charge trapped during one run is still there when the next starts.<br><br><b>Set gate &amp; read</b> takes a single reading at one gate voltage.<br><br><b>Click a point</b> on the transfer curve to see the potential, current and carrier maps of that reading (solved again on the spot). <b>● Live</b> or Esc goes back to the latest reading. <b>Clear</b> empties the graph (Undo for a few seconds); the chip keeps its trapped charge.">?</span></h3>
        <div class="row"><button class="btn go" id="btnRun">▶ Run</button><button class="btn" id="btnPause" disabled>❚❚ Pause</button><button class="btn" id="btnStop" disabled>■ Stop</button>
          <span class="grow"></span><select class="field" id="speed" style="width:auto;" title="How fast simulated time passes"><option value="1">real time</option><option value="10" selected>× 10</option><option value="100">× 100</option><option value="0">as fast as possible</option></select></div>
        <div class="progress"><div id="prog"></div></div>
        <div class="hint" id="runStatus" style="margin-top:calc(.25*var(--r));">—</div>
        <div class="row" style="margin-top:calc(.45*var(--r));"><span class="hint">Gate</span><input class="field" id="oneVg" type="number" step="any" value="0" style="width:calc(5*var(--r));"><span class="hint">V</span><button class="btn small" id="btnOne">Set gate &amp; read</button></div>
        <div class="runs" id="runs"></div>
        <div class="row" style="margin-top:calc(.45*var(--r));"><button class="btn small" id="btnExport2">Export CSV</button><button class="btn small" id="btnClearRuns">Clear runs</button></div>
      </div>
    </div>

    <!-- centre: device / FEM view and the two plots -->
    <div class="center">
      <div class="panel viewpanel">
        <div class="vhead">
          <span class="title">Device</span>
          <div class="seg" id="viewSeg">
            <button data-v="top" class="on" title="Seen from above: the channel, electrodes, probes">Top view</button>
            <button data-v="3d" title="The rebuilt device in 3D (drag to rotate)">3D</button>
            <button data-v="phi" title="FEM: electric potential in the channel and the metal">Potential</button>
            <button data-v="j" title="FEM: current density in the channel">Current</button>
            <button data-v="n" title="Carrier density in the channel (model)">Carriers</button>
          </div>
          <label class="row hint" title="Show the finite-element mesh: one square element per voxel column" style="gap:calc(.25*var(--r));"><input type="checkbox" id="showMesh"> mesh</label>
          <span class="grow"></span>
          <span class="hint" id="viewInfo"></span>
          <button class="btn small undo" id="btnLive" hidden title="These maps belong to a point you clicked on the transfer curve. Back to the maps of the latest reading (or press Esc).">● Live</button>
        </div>
        <div class="vbody" id="viewBody"><canvas id="viewCanvas"></canvas><canvas id="isoCanvas" style="display:none;"></canvas><div class="vmsg" id="viewMsg">Load a recipe to rebuild the device.</div><div class="busy" id="busy" hidden>Rebuilding the device…</div></div>
      </div>
      <div class="plots">
        <div class="panel viewpanel">
          <div class="vhead">
            <span class="title">Transfer curve</span>
            <select class="field" id="qtySel" style="width:auto;max-width:calc(17*var(--r));min-width:calc(8*var(--r));flex:0 1 auto;" title="What to plot">
              <option value="G2">Conductance, 2-probe: I / V_SD</option>
              <option value="R2">Resistance, 2-probe: V_SD / I</option>
              <option value="G4">Conductance, 4-probe: I / V₁₂</option>
              <option value="R4">Resistance, 4-probe: V₁₂ / I</option>
              <option value="S2">Sheet conductance σ = G·L/W, 2-probe</option>
              <option value="ID">Current I (at fixed V_SD)</option>
              <option value="IG">Gate leakage current |I_G|</option>
            </select>
            <select class="field" id="unitSel" style="width:auto;" title="Units of conductance"><option value="uS">µS</option><option value="g0">4e²/h</option></select>
            <label class="row hint" title="Logarithmic vertical axis: needed to see a transistor switch off (subthreshold swing, on/off ratio)" style="gap:calc(.2*var(--r));flex:none;"><input type="checkbox" id="tcLog"> log</label>
            <span class="grow"></span>
            <div class="legendrow" title="Solid: sweeping in the direction Start → Stop. Dashed: sweeping back."><span class="lg"><i></i>fwd</span><span class="lg"><i class="dash"></i>back</span></div>
            <button class="btn small" id="btnClearPlot" style="flex:none;" title="Clear the graph: removes all runs (export them first if you want to keep them). The chip itself is not reset: its trapped charge stays.">Clear</button>
          </div>
          <div class="vbody" id="tcBody"><canvas id="tcCanvas"></canvas><div class="vmsg" id="tcMsg">No measurement yet.</div></div>
        </div>
        <div class="panel viewpanel">
          <div class="vhead"><span class="title">Bands and Fermi level</span><span class="q" id="bandTip" data-tip="<b>Left:</b> the Dirac cone of graphene, E = ±ħv_F|k|, filled with electrons up to the Fermi level E_F (shaded). The grey band around E = 0 is the spread of the charge puddles.<br><br><b>Right:</b> E_F against the gate voltage, as the run goes. E_F = 0 (the Dirac point) is where the conductance is lowest. The dashed curve is ideal, undoped graphene without traps: the measured curve is shifted by the residual doping and, between the forward and backward sweeps, by the trapped charge.<br><br>These are model quantities, not measured ones.">?</span><span class="grow"></span><span class="hint" id="bandInfo"></span></div>
          <div class="vbody" id="bandBody"><canvas id="bandCanvas"></canvas><div class="vmsg" id="bandMsg" hidden>Hidden in this session (Settings).</div></div>
        </div>
      </div>
    </div>

    <!-- right: physics -->
    <div class="col phys" id="physCol">
      <div class="colhead">Physics</div>
      <button class="btn theorybtn" id="btnTheory" title="The background theory in ten steps, with figures: bands, the gate as a capacitor, carriers and mobility, the transistor equation, hysteresis, geometry, contacts, the mean free path, ballistic transport">📖 The field effect, step by step</button>
      <div class="card"><h3>Live readout <span class="q" data-tip="The last reading. Black: what the instruments measure. <span style='color:#c4b5fd'>Purple</span>: model quantities that no instrument shows directly (the carrier density and Fermi level in the middle of the channel).">?</span></h3><div class="readout" id="readout"></div></div>
      <div class="card"><h3>The device <span class="q" data-tip="Read off the rebuilt device. L/W is the number of squares of the channel between the S and D electrodes, found by the same finite-element model with perfect contacts: for any shape, R_channel = R_□ · L/W.">?</span></h3><div class="readout" id="devInfo"></div></div>
      <div class="card" id="modelCard"></div>
      <div class="card" id="hiddenCard"></div>
      <div class="card" id="helperCard"></div>
    </div>
  </div>
  <div id="tip"></div>
</div>
<div class="modal-back" id="modalBack"><div class="modal" id="modal"></div></div>
<div id="toast"></div>
<input type="file" id="fileIn" accept=".json,application/json" hidden></div>`;

// size the 16:9 stage to fit its container; returns a function to call again on resize
export function fitStage(root, container) {
  const stage = root.getElementById('stage');
  return () => {
    const W = container.clientWidth, H = container.clientHeight;
    if (!(W > 0 && H > 0)) return false;
    const w = Math.min(W, (H * 16) / 9), h = (w * 9) / 16;
    stage.style.width = w + 'px'; stage.style.height = h + 'px';
    const r = Math.max(8, Math.min(24, w * 0.0084)) + 'px';
    stage.style.setProperty('--r', r);
    root.getElementById('stageWrap').style.setProperty('--r', r);   // for the dialogs and the toast beside the stage
    return true;
  };
}
