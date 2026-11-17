EBL Workbench modules
=====================

A module is the part of the Workbench for one machine or one kind of device. Modules are in the
Modules tab, picked from its list. This version has two built in, so you need no files for them:

  JEOL 9500             plan a write on the JEOL JBX-9500FS at DTU Nanolab: write time, dose ranks,
                        the jobdeck and schedule
  2D FET                measure the transistor made in Fab Studio, with a channel of graphene,
                        hBN/graphene/hBN or MoS2: probes, gate sweeps, a finite-element transport
                        model, hysteresis and gate breakdown

Other modules, or newer versions of these, come as single files named <id>.ebw-module.js:

  EBL Workbench Pro:   put module files in this folder. Every .js file here is loaded when the
                       Workbench starts. A file with the name of a built-in module replaces it.
  HTML version:        Settings (the gear in the title bar) -> Modules -> Load module file...
                       The browser keeps it; Remove forgets it again (and brings back the built-in
                       copy it replaced).

Settings -> Modules also lists the modules in use and switches any of them off. A module's settings
are saved in the project file and are kept even when the module is missing or switched off.

Only load modules from people you trust: a module runs with full access to the Workbench and your
project.

Writing a module: see DESIGN.md section 12 and pro/modules/ in
https://github.com/peterboggild/EBL-workbench (build one with: node build.js --module <id>).
