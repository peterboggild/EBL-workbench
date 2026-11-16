// The one door to EBL Workbench: Graphene FET rebuilds a device with the Workbench's own Fab Studio
// engine, so a recipe exported there replays here voxel for voxel. Imported from the Workbench
// source tree at build time (esbuild bundles it); nothing is copied.

export { createFabEngine } from '../../../../src/core/fab/engine.js';
export { M, MAT_NAMES, MAT_COLOR, isMetal, isResist } from '../../../../src/core/fab/materials.js';
// the Workbench's 3D voxel view (painter's algorithm on a canvas, layer labels beside the block)
export { createIso } from '../../../../src/ui/fab/iso3d.js';
