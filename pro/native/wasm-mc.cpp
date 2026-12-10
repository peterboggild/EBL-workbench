// The Monte Carlo as WebAssembly (PLAN-ELECTRON-WASM.md, stage W2): the native core's own transport (mc.cpp),
// called from a Web Worker — one instance per worker, one thread each, so the browser keeps all its threads and
// needs no SharedArrayBuffer (GitHub Pages, iPhone). The same payload as the core's mcInit (result.js
// transportPayload: the merged config and the physics tables, JSON) and the same merged result as its mcBatches
// (result.js addAggregate). Built by tools/build-wasm.mjs into src/workers/wasm/ebw-mc.cjs.
#include "mc.h"
#include <emscripten/emscripten.h>
#include <string>

using json = nlohmann_lmp::json;

static mc::Transport T;
static std::string out, err;

extern "C" {
// payload: transportPayload(t) as JSON text → 0, or 1 with ebw_mc_error() saying why
EMSCRIPTEN_KEEPALIVE int ebw_mc_init(const char *payload) {
    try {
        const json p = json::parse(payload);
        T = mc::Transport();
        T.init(p.at("cfg"), p.at("tables"));
        return 0;
    } catch (const std::exception &e) { err = e.what(); return 1; }
}
// batches [from, from + count) of perBatch electrons, merged → JSON text (valid until the next call), or null
EMSCRIPTEN_KEEPALIVE const char *ebw_mc_batches(int perBatch, unsigned seed, int from, int count) {
    try {
        out = T.runBatches(perBatch, seed, from, count, 1).dump();
        return out.c_str();
    } catch (const std::exception &e) { err = e.what(); return nullptr; }
}
EMSCRIPTEN_KEEPALIVE const char *ebw_mc_error() { return err.c_str(); }
}
