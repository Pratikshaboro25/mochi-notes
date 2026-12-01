// Background service worker: the only part of the extension that talks to the AI API.
// Keeping the API call here (not in content.js) means the request isn't subject to
// YouTube's page restrictions, and the API key never touches the YouTube page.

// Models are tried in order. Google retires old model names over time (a retired one
// returns 404), so if the first is gone the request falls back to the next.
// "gemini-flash-latest" is Google's alias that always points at the current Flash model.
const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-flash-latest"];
const MAX_NOTES_PER_REQUEST = 30;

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

    let res;
    for (const model of GEMINI_MODELS) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": geminiApiKey },
            body
        });
        if (res.status !== 404) break; // 404 = this model name was retired, try the next one
    }

    if (!res.ok) {
        const messages = {
            400: "The AI request was rejected. Check that your API key is correct.",
            401: "Your API key isn't valid. Paste a new one in the extension popup.",
            403: "Your API key doesn't have access. Create a new key in Google AI Studio.",
            404: "The AI model isn't available right now. Try again later.",
            429: "Too many requests for the free tier. Wait a minute and try again."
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
