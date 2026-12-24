// Mochi Notes demo: a stand-in for the parts of the chrome extension API the interface uses.
// Data lives in memory (and in this tab's sessionStorage, so a reload keeps it). Nothing is sent
// anywhere: the AI buttons return the prepared sample replies in sample-data.js, and only for
// the sample notes. Notes you write yourself in the demo get a clear "no live AI here" message.
(function () {
    const KEY = "mochi-demo-v1";
    let data;
    try { data = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { data = null; }
    if (!data) data = structuredClone(window.MochiSampleData.data);
    const listeners = [];
    const persist = () => { try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage may be blocked */ } };
    const pick = keys => {
        if (keys === null || keys === undefined) return structuredClone(data);
        const list = Array.isArray(keys) ? keys : typeof keys === "string" ? [keys] : Object.keys(keys);
        return Object.fromEntries(list.filter(k => k in data).map(k => [k, structuredClone(data[k])]));
    };

    const local = {
        get: async keys => pick(keys),
        set: async obj => {
            const changes = {};
            Object.entries(obj).forEach(([k, v]) => { changes[k] = { oldValue: data[k], newValue: v }; data[k] = structuredClone(v); });
            persist();
            listeners.forEach(fn => fn(changes, "local"));
        },
        remove: async keys => { [].concat(keys).forEach(k => delete data[k]); persist(); }
    };

    function reply(task, notes) {
        const R = window.MochiSampleReplies;
        const usable = notes.filter(n => (n.text.match(/[\p{L}\p{N}]+/gu) || []).length >= 2);
        const index = new Map(usable.map((n, i) => [n.id, i]));
        const sampleOnly = usable.every(n => n.id.startsWith("s-"));
        if (!sampleOnly) {
            return { ok: false, code: "demo", error: "Live AI isn't available in the demo, so these notes can't be sent anywhere. Try quick cards, or install the extension and add your own key." };
        }
        let text;
        if (task === "flashcards") {
            const cards = usable.filter(n => R.flashcards[n.id]).map(n => ({ noteIndex: index.get(n.id), ...R.flashcards[n.id] }));
            text = JSON.stringify({ insufficient: false, reason: "", cards });
        } else {
            const map = item => ({ text: item.text, notes: item.notes.filter(id => index.has(id)).map(id => index.get(id)) });
            const s = R.summary;
            text = JSON.stringify({ insufficient: false, reason: "", summary: map(s.summary), keyConcepts: s.keyConcepts.map(map), revisionQuestions: s.revisionQuestions.map(map), reviewTopics: s.reviewTopics.map(map) });
        }
        return { ok: true, demo: true, text, provider: "demo", model: null, structured: true, latencyMs: 0, noteIds: usable.map(n => n.id), truncated: false };
    }

    // In the extension the single store lives in the background worker; here it lives in this
    // tab and answers the same messages (the demo is one tab, so one queue is enough).
    let store = null;
    window.MochiChrome = {
        storage: { local, onChanged: { addListener: fn => listeners.push(fn) } },
        runtime: {
            sendMessage: msg => new Promise(resolve => {
                if (msg && msg.type === "STORE") {
                    store = store || window.MochiStore.createStore(local);
                    window.MochiStore.handleMessage(store, msg).then(resolve);
                } else if (msg && msg.type === "AI_GENERATE") {
                    setTimeout(() => resolve(reply(msg.task, msg.notes)), 900); // short pause so the loading state is visible
                } else {
                    resolve(undefined);
                }
            })
        }
    };
    window.MochiDemoReset = () => { try { sessionStorage.removeItem(KEY); } catch (e) { /* storage may be blocked */ } location.reload(); };
})();
