// Background service worker: the only part of the extension that talks to the AI API.
// Keeping the API call here (not in content.js) means the request isn't subject to
// YouTube's page restrictions, and the API key never touches the YouTube page.

const GEMINI_MODEL = "gemini-2.5-flash"; // change here if Google AI Studio lists a newer model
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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
    const res = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiApiKey
        },
        body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.3 }
        })
    });

    if (!res.ok) {
        const detail = await res.text();
        throw new Error(`Gemini API error ${res.status}: ${detail.slice(0, 200)}`);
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
