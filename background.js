// Background service worker: the only part of the extension that talks to the AI API.
// Keeping the API call here (not in content.js) means the request isn't subject to
// YouTube's page restrictions, and the API key never touches the YouTube page.

// No model version is hard-coded. Google retires model names over time, so:
// 1. "gemini-flash-latest" is Google's own alias that always points at the current Flash model.
// 2. If that ever fails, the extension asks Google which models this key can use,
//    picks the newest Flash model, and remembers it for next time.
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-flash-latest";

// Asks Google for the models available to this key and returns the newest stable Flash model.
async function discoverFlashModel(apiKey){
    const res = await fetch(`${API_BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
    if (!res.ok) return null;
    const data = await res.json();
    const candidates = (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map(m => m.name.replace("models/", ""))
        .filter(name => name.includes("flash"))
        .filter(name => !/lite|preview|exp|tts|image|audio|live|thinking|embedding/.test(name));
    // Newest first: compare the version number in the name (e.g. 3.8 > 2.5)
    const version = name => parseFloat((name.match(/(\d+(\.\d+)?)/) || [0, 0])[1]);
    candidates.sort((a, b) => version(b) - version(a));
    return candidates[0] || null;
}
const MAX_NOTES_PER_REQUEST = 30;

// Busy or temporary errors are retried with a short wait (1.5s, then 3s).
// A retired model (404) or a model that stays busy moves on to the next one.
const RETRYABLE = [429, 500, 502, 503, 504];

async function tryModels(models, apiKey, body){
    let res;
    for (const model of models) {
        for (let attempt = 1; attempt <= 3; attempt++) {
            res = await fetch(`${API_BASE}/models/${model}:generateContent`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
                body
            });
            if (res.ok) return res;
            if (res.status === 404) break;               // retired model: try the next one
            if (!RETRYABLE.includes(res.status)) return res; // real error (e.g. bad key): stop
            if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 1500));
        }
    }
    return res;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "GENERATE_FLASHCARDS") {
        generateFlashcards(msg.notes, msg.videoTitle)
            .then(cards => sendResponse({ ok: true, cards }))
            .catch(err => sendResponse({ ok: false, error: err.message }));
        return true; // keeps the message channel open for the async response
    }
});

async function generateFlashcards(notes, videoTitle){
    const { geminiApiKey } = await chrome.storage.local.get("geminiApiKey");
    if (!geminiApiKey) {
        throw new Error("Add your Gemini API key in the extension popup first.");
    }

    const batch = notes.slice(0, MAX_NOTES_PER_REQUEST);
    const noteLines = batch.map((n, i) => `${i}. [${n.timestamp}] ${n.text}`).join("\n");

    const prompt =
`You are helping a student revise a YouTube lecture titled "${videoTitle}".
These are the student's own timestamped notes, numbered from 0:
${noteLines}

Write one flashcard per note that tests understanding of the idea in that note, not word-for-word recall.
Rules:
- Use only information in the notes. Do not add facts that are not there.
- Question under 20 words. Answer under 40 words.
- If a note is too vague to make a useful question (for example "see this part again"), skip it.
Return a JSON array of objects with keys "noteIndex" (the note's number), "question" and "answer".`;

    const body = JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.3 }
    });

    // Try the remembered model (if any), then Google's "latest" alias.
    const { geminiModel } = await chrome.storage.local.get("geminiModel");
    const models = [...new Set([geminiModel, DEFAULT_MODEL].filter(Boolean))];

    let res = await tryModels(models, geminiApiKey, body);

    // Still failing because of the model (retired or stuck busy)? Ask Google what's available.
    if (!res.ok && (res.status === 404 || RETRYABLE.includes(res.status))) {
        const discovered = await discoverFlashModel(geminiApiKey);
        if (discovered && !models.includes(discovered)) {
            res = await tryModels([discovered], geminiApiKey, body);
            if (res.ok) await chrome.storage.local.set({ geminiModel: discovered });
        }
    }

    if (!res.ok) {
        const messages = {
            400: "The AI request was rejected. Check that your API key is correct.",
            401: "Your API key isn't valid. Paste a new one in the extension popup.",
            403: "Your API key doesn't have access. Create a new key in Google AI Studio.",
            404: "The AI model isn't available right now. Try again later.",
            429: "Too many requests for the free tier. Wait a minute and try again.",
            500: "Google's AI service had a hiccup. Try again in a minute.",
            503: "Google's AI service is busy right now. Try again in a minute."
        };
        throw new Error(messages[res.status] || `The AI service returned an error (${res.status}). Try again.`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("The AI returned an empty response. Try again.");

    return parseCards(text, batch);
}

// The model is asked for JSON, but its output is still untrusted:
// validate every field and map each card back to the real note it came from.
function parseCards(text, notes){
    const cleaned = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim();
    let parsed;
    try {
        parsed = JSON.parse(cleaned);
    } catch (e) {
        throw new Error("Could not read the AI response. Try again.");
    }
    if (!Array.isArray(parsed)) throw new Error("Unexpected AI response format.");

    return parsed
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
