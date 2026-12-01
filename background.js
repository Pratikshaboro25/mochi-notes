// ==========================================
// MOCHI NOTES - MULTI-PROVIDER AI SERVICE
// Gemini + OpenAI, automatic model choice, careful retries
// ==========================================
// The only part of the extension that talks to an AI API. Keeping the calls here
// (not in content.js) means API keys never touch the YouTube page.
//
// Reliability rules:
// - No model version has to be right forever. Gemini uses Google's "latest" alias and,
//   if that fails, asks Google which Flash models this key can use. OpenAI does the same.
// - Busy errors (500/503) get one quick retry. Quota errors (429) are NOT retried on the
//   same model, because retrying only burns more of the free quota.
// - Every call has a time limit, so nothing hangs forever.
// - If everything fails, content.js offers "quick cards" built without AI.

const MAX_NOTES_PER_REQUEST = 30;
const REQUEST_TIMEOUT_MS = 20000;
const RETRYABLE = [500, 502, 503, 504];

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_DEFAULT_MODEL = "gemini-flash-latest"; // Google's alias for the current Flash model
const OPENAI_API = "https://api.openai.com/v1";
const OPENAI_DEFAULT_MODELS = ["gpt-4.1-mini", "gpt-4o-mini"];

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "GENERATE_FLASHCARDS") {
        generateFlashcards(msg.notes, msg.videoTitle)
            .then(result => sendResponse({ ok: true, cards: result.cards, provider: result.provider, model: result.model }))
            .catch(error => sendResponse({ ok: false, error: error.message }));
        return true; // keeps the message channel open for the async response
    }
});

async function generateFlashcards(notes, videoTitle){
    if (!Array.isArray(notes) || notes.length === 0) {
        throw new Error("No notes available to generate flashcards.");
    }

    const settings = await chrome.storage.local.get(["geminiApiKey", "openaiApiKey", "providerMode", "geminiModel", "openaiModel"]);
    const providers = getProviderOrder(settings.providerMode || "auto-gemini", settings);
    if (providers.length === 0) {
        throw new Error("No API key saved. Add a Gemini or OpenAI key in the Mochi Notes popup.");
    }

    const batch = notes.slice(0, MAX_NOTES_PER_REQUEST);
    const prompt = buildPrompt(batch, videoTitle);

    // Try each provider in order; remember why each one failed.
    const failures = [];
    for (const provider of providers) {
        try {
            const result = provider === "gemini"
                ? await generateWithGemini(settings.geminiApiKey, prompt, settings.geminiModel)
                : await generateWithOpenAI(settings.openaiApiKey, prompt, settings.openaiModel);
            return { cards: parseCards(result.text, batch), provider, model: result.model };
        } catch (error) {
            console.warn(`${provider} flashcard generation failed:`, error);
            failures.push(error.message);
        }
    }
    throw new Error(failures.join(" "));
}

function buildPrompt(batch, videoTitle){
    const noteLines = batch.map((note, i) => `${i}. [${note.timestamp}] ${note.text}`).join("\n");
    return `You are helping a student revise a YouTube lecture titled "${videoTitle}".

These are the student's own timestamped notes, numbered from 0:
${noteLines}

Write one flashcard per note that tests understanding of the idea in that note, not word-for-word recall.
Rules:
- Use only information in the notes. Do not add facts that are not there.
- Question under 20 words. Answer under 40 words.
- If a note is too vague to make a useful question (for example "see this part again"), skip it.
- Keep the note's number in "noteIndex".

Return ONLY a valid JSON object in this exact shape:
{"cards":[{"noteIndex":0,"question":"...","answer":"..."}]}`;
}

function getProviderOrder(mode, settings){
    if (mode === "gemini") return settings.geminiApiKey ? ["gemini"] : [];
    if (mode === "openai") return settings.openaiApiKey ? ["openai"] : [];
    const order = mode === "auto-openai" ? ["openai", "gemini"] : ["gemini", "openai"];
    return order.filter(p => p === "gemini" ? Boolean(settings.geminiApiKey) : Boolean(settings.openaiApiKey));
}

// ---------- Shared request helpers ----------

// One API call with a time limit, so a stuck request can't hang forever.
async function timedFetch(url, options){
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
// Retired model (404) or used-up quota (429) moves straight to the next model.
// Anything else (bad key, bad request) stops, because another model won't fix it.
async function tryModels(models, call){
    let res;
    let model;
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

// Turns an HTTP error into a short message a student can act on.
async function friendlyError(providerName, res){
    let detail = "";
    try { detail = await res.text(); } catch (e) {}
    if (res.status === 429) {
        if (/per ?day|PerDay|daily/i.test(detail)) return `${providerName}: today's free limit is used up.`;
        if (/insufficient_quota|billing/i.test(detail)) return `${providerName}: no API credit left on this account.`;
        return `${providerName}: rate limit reached, wait a minute and try once.`;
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

async function generateWithGemini(apiKey, prompt, preferredModel){
    const { geminiDiscoveredModel } = await chrome.storage.local.get("geminiDiscoveredModel");
    const preferred = preferredModel && preferredModel !== "auto" ? preferredModel : null;
    const models = [...new Set([preferred, geminiDiscoveredModel, GEMINI_DEFAULT_MODEL].filter(Boolean))];

    let body = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
            maxOutputTokens: 2048,
            // Writing flashcards doesn't need the model's slow "thinking" step, so it's turned off for speed.
            thinkingConfig: { thinkingBudget: 0 }
        }
    };

    const call = async model => {
        let res = await timedFetch(`${GEMINI_API}/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(body)
        });
        // Some models don't accept the "no thinking" setting; if so, retry once without it.
        if (res.status === 400 && body.generationConfig.thinkingConfig) {
            const { thinkingConfig, ...rest } = body.generationConfig;
            body = { ...body, generationConfig: rest };
            res = await call(model);
        }
        return res;
    };

    let { res, model } = await tryModels(models, call);

    // Still failing because of the model? Ask Google which Flash models this key can use.
    if (!res.ok && [404, 429, ...RETRYABLE].includes(res.status)) {
        const discovered = await discoverGeminiModel(apiKey);
        if (discovered && !models.includes(discovered)) {
            ({ res, model } = await tryModels([discovered], call));
            if (res.ok) await chrome.storage.local.set({ geminiDiscoveredModel: discovered });
        }
    }

    if (!res.ok) throw new Error(await friendlyError("Gemini", res));
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini returned an empty response.");
    return { text, model };
}

// Newest stable Flash model this key can use (skips lite, preview and experimental ones).
async function discoverGeminiModel(apiKey){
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

async function generateWithOpenAI(apiKey, prompt, preferredModel){
    const { openaiDiscoveredModel } = await chrome.storage.local.get("openaiDiscoveredModel");
    const models = [...new Set([preferredModel, openaiDiscoveredModel, ...OPENAI_DEFAULT_MODELS].filter(Boolean))];

    const call = model => timedFetch(`${OPENAI_API}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
        body: JSON.stringify({
            model,
            messages: [
                { role: "system", content: "You create accurate study flashcards. Follow the user's output format exactly." },
                { role: "user", content: prompt }
            ],
            response_format: { type: "json_object" },
            temperature: 0.3
        })
    });

    let { res, model } = await tryModels(models, call);

    // Listed models retired? Ask OpenAI which small chat models this key can use.
    if (!res.ok && res.status === 404) {
        const discovered = await discoverOpenAIModel(apiKey);
        if (discovered && !models.includes(discovered)) {
            ({ res, model } = await tryModels([discovered], call));
            if (res.ok) await chrome.storage.local.set({ openaiDiscoveredModel: discovered });
        }
    }

    if (!res.ok) throw new Error(await friendlyError("OpenAI", res));
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error("OpenAI returned an empty response.");
    return { text, model };
}

async function discoverOpenAIModel(apiKey){
    const res = await timedFetch(`${OPENAI_API}/models`, { headers: { "Authorization": `Bearer ${apiKey}` } });
    if (!res.ok) return null;
    const data = await res.json();
    const ids = (data.data || []).map(m => m.id)
        .filter(id => /^gpt-/.test(id) && id.includes("mini") && !/audio|realtime|search|transcribe|tts|preview/.test(id));
    ids.sort().reverse(); // newer names sort later, so reversed puts them first
    return ids[0] || null;
}

// ---------- Parse and validate ----------
// The model is asked for JSON, but its output is still untrusted:
// validate every field and map each card back to the real note it came from.
function parseCards(text, notes){
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let parsed;
    try {
        parsed = JSON.parse(cleaned);
    } catch (e) {
        throw new Error("Could not read the AI response. Try again.");
    }
    // Accept both { cards: [...] } and a bare array.
    const cards = Array.isArray(parsed) ? parsed : parsed?.cards;
    if (!Array.isArray(cards)) throw new Error("Unexpected AI response format.");

    return cards
        .filter(c => c && typeof c.question === "string" && typeof c.answer === "string")
        .filter(c => c.question.trim() !== "" && c.answer.trim() !== "")
        .map(c => {
            const note = Number.isInteger(c.noteIndex) ? notes[c.noteIndex] : undefined;
            return {
                noteId: note ? note.id : null,
                timestamp: note ? note.timestamp : "",
                question: c.question.trim(),
                answer: c.answer.trim()
            };
        });
}
