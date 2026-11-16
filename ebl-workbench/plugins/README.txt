EBL Workbench plugins
=====================

A plugin is a module with a tab of its own, for one machine or one application, in a single file
named <id>.ebw-plugin.js. The JEOL JBX-9500FS module (DTU Nanolab) is a plugin built into this
version of the Workbench; you do not need a file for it.

  EBL Workbench Pro:   put plugin files in this folder. Every .js file here is loaded when the
                       Workbench starts.
  HTML version:        Settings (the gear in the title bar) -> Plugins -> Load plugin file...
                       The browser keeps it; Remove forgets it again.

Settings -> Plugins also lists the plugins in use and switches any of them off (e.g. a machine
module you do not need). A plugin's settings are saved in the project file and are kept even when
the plugin is missing or switched off.

Only load plugins from people you trust: a plugin runs with full access to the Workbench and your
project.

Writing a plugin: see DESIGN.md section 12 and pro/plugins/jeol9500 in
https://github.com/peterboggild/EBL-workbench (build one with: node build.js --plugin <id>).
