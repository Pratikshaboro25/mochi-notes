// Loads background.js in a sandbox with a fake chrome API and fake fetch,
// to test provider order, consent, structured-output fallbacks and retries without any real API calls.
const test = require("node:test");
const assert = require("node:assert/strict");

const { loadBackground } = require("../eval/load-background.js");

function load({ storage = {}, responses = [] } = {}) {
    const calls = [];
    const queue = responses.slice();
    const fetch = async (url, options) => {
        calls.push({ url, body: options && options.body ? JSON.parse(options.body) : null });
        const next = queue.shift() || { status: 500, body: "" };
        return { ok: next.status === 200, status: next.status, json: async () => next.body, text: async () => JSON.stringify(next.body || "") };
    };
    const { bg, store } = loadBackground({ storage, fetch, fastTimers: true });
    return { bg, calls, store };
}

const notes = [{ id: "a", timestamp: "0:10", text: "Inertia: an object keeps its state of rest or motion unless a net force acts" }];
const consent = (providers) => ({ version: 1, providers: Object.fromEntries(providers.map(p => [p, Date.now()])) });
const gemini = (text) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] } }] } });
const openai = (text) => ({ status: 200, body: { choices: [{ message: { content: text } }] } });

test("nothing is sent without a key or without consent", async () => {
    let { bg, calls } = load();
    await assert.rejects(bg.generate("flashcards", notes, "t"), e => e.code === "no-key");
    ({ bg, calls } = load({ storage: { geminiApiKey: "k" } }));
    await assert.rejects(bg.generate("flashcards", notes, "t"), e => e.code === "consent");
    assert.equal(calls.length, 0);
});

test("thin notes are refused before any request", async () => {
    const { bg, calls } = load({ storage: { geminiApiKey: "k", aiConsent: consent(["gemini"]) } });
    await assert.rejects(bg.generate("flashcards", [{ id: "x", text: "too short" }], "t"), e => e.code === "insufficient");
    assert.equal(calls.length, 0);
});

test("Gemini request carries the schema; a 400 drops thinking, then the schema", async () => {
    const { bg, calls } = load({ storage: { geminiApiKey: "k", aiConsent: consent(["gemini"]) }, responses: [{ status: 400 }, { status: 400 }, gemini('{"cards":[]}')] });
    const r = await bg.generate("flashcards", notes, "t");
    assert.equal(r.provider, "gemini");
    assert.equal(r.structured, false);
    assert.equal(calls[0].body.generationConfig.responseSchema.type, "OBJECT");
    assert.ok("thinkingConfig" in calls[0].body.generationConfig);
    assert.ok(!("thinkingConfig" in calls[1].body.generationConfig) && "responseSchema" in calls[1].body.generationConfig);
    assert.ok(!("responseSchema" in calls[2].body.generationConfig));
    assert.equal(typeof r.latencyMs, "number");
});

test("OpenAI uses strict json_schema and falls back to json_object on 400", async () => {
    const { bg, calls } = load({ storage: { openaiApiKey: "k", providerMode: "openai", aiConsent: consent(["openai"]) }, responses: [{ status: 400 }, openai('{"cards":[]}')] });
    const r = await bg.generate("summary", notes, "t");
    assert.equal(calls[0].body.response_format.type, "json_schema");
    assert.equal(calls[0].body.response_format.json_schema.strict, true);
    assert.equal(calls[1].body.response_format.type, "json_object");
    assert.equal(r.structured, false);
});

test("busy errors retry once; quota errors move on; Auto mode falls back to the other provider", async () => {
    const { bg, calls } = load({
        storage: { geminiApiKey: "g", openaiApiKey: "o", aiConsent: consent(["gemini", "openai"]) },
        responses: [{ status: 503 }, { status: 503 }, { status: 429 }, { status: 500 }, openai('{"cards":[]}')]
    });
    const r = await bg.generate("flashcards", notes, "t");
    assert.equal(r.provider, "openai");
    assert.ok(calls.filter(c => c.url.includes("generativelanguage")).length >= 2);
});

test("only providers the student agreed to are used", async () => {
    const { bg, calls } = load({ storage: { geminiApiKey: "g", openaiApiKey: "o", aiConsent: consent(["openai"]) }, responses: [openai('{"cards":[]}')] });
    const r = await bg.generate("flashcards", notes, "t");
    assert.equal(r.provider, "openai");
    assert.ok(calls.every(c => c.url.includes("openai")));
});

test("error messages are short and actionable", async () => {
    const { bg } = load({ storage: { geminiApiKey: "g", providerMode: "gemini", aiConsent: consent(["gemini"]) }, responses: [{ status: 401 }] });
    await assert.rejects(bg.generate("flashcards", notes, "t"), /Gemini: the API key isn't valid/);
});

test("schema conversion for Gemini", () => {
    const { bg } = load();
    const out = bg.toGeminiSchema({ type: "object", additionalProperties: false, properties: { a: { type: "array", items: { type: "integer" } } }, required: ["a"] });
    assert.deepEqual(JSON.parse(JSON.stringify(out)), { type: "OBJECT", properties: { a: { type: "ARRAY", items: { type: "INTEGER" } } }, required: ["a"] });
});

test("the background worker hosts the single store that tabs send changes to", async () => {
    const { bg, store } = load();
    const note = await bg.store.addNoteWithXp({ videoId: "v", text: "Inertia keeps objects moving" });
    assert.equal(store.notes.length, 1);
    assert.equal(store.notes[0].id, note.note.id);
    assert.equal(store.pet.xp, 2);
});
