// Mochi Notes: background service worker (the only part that talks to an AI API)
// Keeping the calls here means API keys never touch the YouTube page.
//
// Reliability rules:
// - Structured output: the request includes a JSON schema. If a provider or model rejects
//   that setting (HTTP 400), the request is retried once in plain JSON mode, and the reply
//   is still validated field by field in lib/ai.js.
// - Busy errors (5xx, timeouts) get one quick retry. Quota errors (429) are not retried on
//   the same model, because retrying only burns more of the free quota.
// - Every call has a time limit. In Auto mode, if one provider fails, the other is tried.
// - Nothing is sent unless the student has agreed to send notes to that provider.
//
// It also owns the ONLY data store: every tab sends its changes here (lib/store.js),
// so saves from two tabs at the same moment are applied one after the other.
importScripts("lib/similarity.js", "lib/srs.js", "lib/gamification.js", "lib/store.js", "lib/ai.js");

const store = MochiStore.createStore(chrome.storage.local);

const REQUEST_TIMEOUT_MS = 25000;
const RETRYABLE = [500, 502, 503, 504];
const CONSENT_VERSION = 1;

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_DEFAULT_MODEL = "gemini-flash-latest"; // Google's alias for the current Flash model
const OPENAI_API = "https://api.openai.com/v1";
const OPENAI_DEFAULT_MODELS = ["gpt-4.1-mini", "gpt-4o-mini"];
const PROVIDER_NAMES = { gemini: "Gemini", openai: "OpenAI" };

const TASKS = {
    flashcards: { schema: MochiAI.FLASHCARD_SCHEMA, schemaName: "flashcards", prompt: MochiAI.buildFlashcardPrompt, maxTokens: 2048 },
    summary: { schema: MochiAI.SUMMARY_SCHEMA, schemaName: "summary", prompt: MochiAI.buildSummaryPrompt, maxTokens: 2048 }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "STORE") {
        MochiStore.handleMessage(store, msg).then(sendResponse);
        return true;
    }
    if (msg && msg.type === "AI_GENERATE" && TASKS[msg.task]) {
        generate(msg.task, msg.notes, msg.videoTitle)
            .then(result => sendResponse({ ok: true, ...result }))
            .catch(error => sendResponse({ ok: false, error: error.message, code: error.code || "error" }));
        return true; // keeps the message channel open for the async reply
    }
    if (msg && msg.type === "OPEN_DEMO") {
        chrome.tabs.create({ url: chrome.runtime.getURL("demo/index.html") });
    }
});

function codedError(message, code) {
    const e = new Error(message);
    e.code = code;
    return e;
}

// Returns raw model text plus provider, model and timing. Parsing happens in the content script,
// next to the notes it refers to, so the same validation code runs in the extension, demo and tests.
async function generate(task, notes, videoTitle) {
    const check = MochiAI.checkNotesSufficient(notes);
    if (!check.ok) throw codedError(check.reason, "insufficient");

    const settings = await chrome.storage.local.get(["geminiApiKey", "openaiApiKey", "providerMode", "geminiModel", "openaiModel", "aiConsent"]);
    const providers = providerOrder(settings.providerMode || "auto-gemini", settings);
    if (providers.length === 0) throw codedError("No API key saved. Add a Gemini or OpenAI key in the Mochi Notes popup, or use quick cards.", "no-key");
    const consented = providers.filter(p => hasConsent(settings.aiConsent, p));
    if (consented.length === 0) throw codedError("Mochi needs your OK before sending notes to an AI provider.", "consent");

    const batch = check.notes.slice(0, MochiAI.LIMITS.maxNotes);
    const prompt = TASKS[task].prompt(batch, videoTitle);
    const failures = [];
    for (const provider of consented) {
        const started = Date.now();
        try {
            const result = provider === "gemini"
                ? await callGemini(settings.geminiApiKey, prompt, settings.geminiModel, TASKS[task])
                : await callOpenAI(settings.openaiApiKey, prompt, settings.openaiModel, TASKS[task]);
            return { text: result.text, provider, model: result.model, structured: result.structured, latencyMs: Date.now() - started, noteIds: batch.map(n => n.id), truncated: check.notes.length > batch.length };
        } catch (error) {
            console.warn(`${provider} ${task} failed:`, error);
            failures.push(error.message);
        }
    }
    throw codedError(failures.join(" "), "provider");
}

function hasConsent(consent, provider) {
    return Boolean(consent && consent.version === CONSENT_VERSION && consent.providers && consent.providers[provider]);
}

function providerOrder(mode, settings) {
    const hasKey = p => Boolean(p === "gemini" ? settings.geminiApiKey : settings.openaiApiKey);
    if (mode === "gemini" || mode === "openai") return hasKey(mode) ? [mode] : [];
    const order = mode === "auto-openai" ? ["openai", "gemini"] : ["gemini", "openai"];
    return order.filter(hasKey);
}

// ---------- Shared request helpers ----------
async function timedFetch(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } catch (e) {
        return { ok: false, status: 504, text: async () => "" }; // timeout or network error: treat as busy
    } finally {
        clearTimeout(timer);
    }
}

// Tries each model in order. Busy (5xx) gets one retry after a second.
// Retired model (404) or used-up quota (429) moves to the next model.
// Anything else (bad key, bad request) stops, because another model won't fix it.
async function tryModels(models, call) {
    let res, model;
    for (model of models) {
        for (let attempt = 1; attempt <= 2; attempt++) {
            res = await call(model);
            if (res.ok) return { res, model };
            if (res.status === 404 || res.status === 429) break;
            if (!RETRYABLE.includes(res.status)) return { res, model };
            if (attempt < 2) await new Promise(r => setTimeout(r, 1000));
        }
    }
    return { res, model };
}

async function friendlyError(providerName, res) {
    let detail = "";
    try { detail = await res.text(); } catch (e) { /* no body */ }
    if (res.status === 429) {
        if (/per ?day|PerDay|daily/i.test(detail)) return `${providerName}: today's free limit is used up.`;
        if (/insufficient_quota|billing/i.test(detail)) return `${providerName}: no API credit left on this account.`;
        return `${providerName}: rate limit reached. Wait a minute and try once.`;
    }
    const messages = {
        400: `${providerName}: the request was rejected. Check that your API key is correct.`,
        401: `${providerName}: the API key isn't valid. Paste a new one in the popup.`,
        403: `${providerName}: this API key doesn't have access.`,
        404: `${providerName}: no available model was found for this key.`,
        500: `${providerName}: the AI service had a hiccup.`,
        503: `${providerName}: the AI service is busy right now.`,
        504: `${providerName}: the AI service took too long to answer.`
    };
    return messages[res.status] || `${providerName}: error ${res.status}.`;
}

// ---------- Gemini ----------
// Gemini's schema format uses upper-case type names (OBJECT, STRING...) and has no additionalProperties.
function toGeminiSchema(schema) {
    if (Array.isArray(schema)) return schema.map(toGeminiSchema);
    if (!schema || typeof schema !== "object") return schema;
    const out = {};
    for (const [key, value] of Object.entries(schema)) {
        if (key === "additionalProperties") continue;
        if (key === "type") out.type = String(value).toUpperCase();
        else if (key === "properties") out.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toGeminiSchema(v)]));
        else if (key === "items") out.items = toGeminiSchema(value);
        else out[key] = value;
    }
    return out;
}

async function callGemini(apiKey, prompt, preferredModel, task) {
    const { geminiDiscoveredModel } = await chrome.storage.local.get("geminiDiscoveredModel");
    const preferred = preferredModel && preferredModel !== "auto" ? preferredModel : null;
    const models = [...new Set([preferred, geminiDiscoveredModel, GEMINI_DEFAULT_MODEL].filter(Boolean))];

    // Settings are dropped one at a time if a model rejects them with a 400.
    const config = {
        responseMimeType: "application/json",
        responseSchema: toGeminiSchema(task.schema),
        temperature: 0.2,
        maxOutputTokens: task.maxTokens,
        thinkingConfig: { thinkingBudget: 0 } // flashcards don't need the slower "thinking" step
    };
    const relaxOrder = ["thinkingConfig", "responseSchema"];

    const call = async model => {
        let res = await timedFetch(`${GEMINI_API}/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: config })
        });
        while (res.status === 400 && relaxOrder.some(k => k in config)) {
            delete config[relaxOrder.find(k => k in config)];
            res = await timedFetch(`${GEMINI_API}/models/${model}:generateContent`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: config })
            });
        }
        return res;
    };

    let { res, model } = await tryModels(models, call);
    if (!res.ok && [404, 429, ...RETRYABLE].includes(res.status)) {
        const discovered = await discoverGeminiModel(apiKey);
        if (discovered && !models.includes(discovered)) {
            ({ res, model } = await tryModels([discovered], call));
            if (res.ok) await chrome.storage.local.set({ geminiDiscoveredModel: discovered });
        }
    }
    if (!res.ok) throw new Error(await friendlyError("Gemini", res));
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map(p => p.text || "").join("");
    if (!text.trim()) throw new Error("Gemini returned an empty response.");
    return { text, model, structured: "responseSchema" in config };
}

// Newest stable Flash model this key can use (skips lite, preview and experimental ones).
async function discoverGeminiModel(apiKey) {
    const res = await timedFetch(`${GEMINI_API}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
    if (!res.ok) return null;
    const data = await res.json();
    const version = name => parseFloat((name.match(/(\d+(\.\d+)?)/) || [0, 0])[1]);
    return (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map(m => m.name.replace("models/", ""))
        .filter(name => name.includes("flash") && !/lite|preview|exp|tts|image|audio|live|thinking|embedding/.test(name))
        .sort((a, b) => version(b) - version(a))[0] || null;
}

// ---------- OpenAI ----------
async function callOpenAI(apiKey, prompt, preferredModel, task) {
    const { openaiDiscoveredModel } = await chrome.storage.local.get("openaiDiscoveredModel");
    const models = [...new Set([preferredModel, openaiDiscoveredModel, ...OPENAI_DEFAULT_MODELS].filter(Boolean))];
    let format = { type: "json_schema", json_schema: { name: task.schemaName, strict: true, schema: task.schema } };

    const send = model => timedFetch(`${OPENAI_API}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
        body: JSON.stringify({
            model,
            messages: [
                { role: "system", content: "You write accurate study material using only the notes you are given. Follow the output format exactly." },
                { role: "user", content: prompt }
            ],
            response_format: format,
            temperature: 0.2
        })
    });
    const call = async model => {
        let res = await send(model);
        if (res.status === 400 && format.type === "json_schema") { // model without structured outputs
            format = { type: "json_object" };
            res = await send(model);
        }
        return res;
    };

    let { res, model } = await tryModels(models, call);
    if (!res.ok && res.status === 404) {
        const discovered = await discoverOpenAIModel(apiKey);
        if (discovered && !models.includes(discovered)) {
            ({ res, model } = await tryModels([discovered], call));
            if (res.ok) await chrome.storage.local.set({ openaiDiscoveredModel: discovered });
        }
    }
    if (!res.ok) throw new Error(await friendlyError("OpenAI", res));
    const data = await res.json();
    const message = data?.choices?.[0]?.message;
    if (message && message.refusal) throw new Error("OpenAI declined to answer this request.");
    const text = message?.content;
    if (!text || !text.trim()) throw new Error("OpenAI returned an empty response.");
    return { text, model, structured: format.type === "json_schema" };
}

async function discoverOpenAIModel(apiKey) {
    const res = await timedFetch(`${OPENAI_API}/models`, { headers: { "Authorization": `Bearer ${apiKey}` } });
    if (!res.ok) return null;
    const data = await res.json();
    const ids = (data.data || []).map(m => m.id)
        .filter(id => /^gpt-/.test(id) && id.includes("mini") && !/audio|realtime|search|transcribe|tts|preview/.test(id));
    ids.sort().reverse();
    return ids[0] || null;
}

// Exposed for the unit tests (they load this file with a stubbed chrome and fetch).
if (typeof globalThis !== "undefined") globalThis.__mochiBackground = { generate, providerOrder, hasConsent, toGeminiSchema, tryModels, CONSENT_VERSION, store };
