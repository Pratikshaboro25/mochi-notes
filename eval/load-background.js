// Runs the extension's background.js in Node with a small stand-in for the chrome API.
// Used by the unit tests (with a fake fetch) and by the AI evaluation (with real fetch),
// so both exercise exactly the code that ships in the extension.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function loadBackground({ storage = {}, fetch, fastTimers = false } = {}) {
    const store = { ...storage };
    const sandbox = {
        console: { warn() {}, log() {}, error: console.error },
        setTimeout: fastTimers ? (fn) => { fn(); return 0; } : setTimeout,
        clearTimeout, AbortController, URL,
        fetch,
        chrome: {
            runtime: { onMessage: { addListener() {} }, getURL: p => p },
            tabs: { create() {} },
            storage: { local: {
                get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(k => k in store).map(k => [k, store[k]])),
                set: async (obj) => { Object.assign(store, obj); }
            } }
        }
    };
    sandbox.globalThis = sandbox;
    const context = vm.createContext(sandbox);
    sandbox.importScripts = (...files) => files.forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), context, { filename: f }));
    vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"), context, { filename: "background.js" });
    return { bg: sandbox.__mochiBackground, store };
}

module.exports = { loadBackground };
