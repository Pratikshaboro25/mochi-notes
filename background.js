
// ==========================================
// MOCHI NOTES - GEMINI BACKGROUND SERVICE
// Multi-model fallback + automatic retries
// ==========================================

// Models are tried in this order.
const GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite"
];

const MAX_NOTES_PER_REQUEST = 30;
const MAX_ATTEMPTS_PER_MODEL = 2;

const BASE_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 10000;

const RETRYABLE_STATUS_CODES = new Set([
    429, 500, 502, 503, 504
]);

// ==========================================
// MESSAGE LISTENER
// ==========================================

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

    if (msg.type === "GENERATE_FLASHCARDS") {

        generateFlashcards(msg.notes, msg.videoTitle)
            .then(result => {
                sendResponse({
                    ok: true,
                    cards: result.cards,
                    model: result.model
                });
            })
            .catch(error => {
                sendResponse({
                    ok: false,
                    error: error.message
                });
            });

        return true;
    }
});


// ==========================================
// GENERATE FLASHCARDS
// ==========================================

async function generateFlashcards(notes, videoTitle) {

    if (!Array.isArray(notes) || notes.length === 0) {
        throw new Error("No notes available to generate flashcards.");
    }

    const { geminiApiKey } =
        await chrome.storage.local.get("geminiApiKey");

    if (!geminiApiKey) {
        throw new Error(
            "Add your Gemini API key in the extension popup first."
        );
    }

    const batch = notes.slice(0, MAX_NOTES_PER_REQUEST);

    const noteLines = batch
        .map((n, i) =>
            `${i}. [${n.timestamp}] ${n.text}`
        )
        .join("\n");

    const prompt = `
You are helping a student revise a YouTube lecture titled "${videoTitle}".

These are the student's timestamped notes:

${noteLines}

Generate one useful flashcard for each note.

Rules:
- Test understanding, not word-for-word memorization.
- Use only information present in the notes.
- Do not invent facts.
- Question should be under 20 words.
- Answer should be under 40 words.
- Skip vague notes that cannot produce useful questions.

Return a JSON array of objects with these keys:
"noteIndex", "question", "answer"

noteIndex must match the original note number.
`;

    const requestBody = {
        contents: [
            {
                parts: [
                    {
                        text: prompt
                    }
                ]
            }
        ],

        generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3
        }
    };

    // Try each model automatically.
    const result = await generateWithModelFallback(
        geminiApiKey,
        requestBody
    );

    const responseText =
        result.data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!responseText) {
        throw new Error(
            `Gemini (${result.model}) returned an empty response.`
        );
    }

    const cards = parseCards(responseText, batch);

    return {
        cards,
        model: result.model
    };
}


// ==========================================
// MULTI-MODEL FALLBACK
// ==========================================

async function generateWithModelFallback(apiKey, requestBody) {

    const errors = [];

    for (const model of GEMINI_MODELS) {

        const url =
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

        console.log(`Trying Gemini model: ${model}`);

        for (
            let attempt = 1;
            attempt <= MAX_ATTEMPTS_PER_MODEL;
            attempt++
        ) {

            let response;

            try {

                response = await fetch(url, {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json",
                        "x-goog-api-key": apiKey
                    },

                    body: JSON.stringify(requestBody)
                });

            } catch (error) {

                errors.push(`${model}: Network error`);

                if (attempt < MAX_ATTEMPTS_PER_MODEL) {
                    await sleep(getRetryDelay(attempt));
                    continue;
                }

                // Try the next model after network failures.
                break;
            }

            // Successful response.
            if (response.ok) {

                console.log(`Gemini success: ${model}`);

                return {
                    model,
                    data: await response.json()
                };
            }

            const detail = await response.text();

            console.warn(
                `Gemini ${model} failed:`,
                response.status,
                detail
            );

            // Model unavailable: immediately try next model.
            if (response.status === 404) {

                errors.push(
                    `${model}: Model unavailable (404)`
                );

                break;
            }

            // Retry temporary errors on the same model.
            if (RETRYABLE_STATUS_CODES.has(response.status)) {

                errors.push(
                    `${model}: HTTP ${response.status}`
                );

                if (attempt < MAX_ATTEMPTS_PER_MODEL) {

                    const retryAfter = getRetryAfterMs(
                        response.headers.get("Retry-After")
                    );

                    await sleep(
                        retryAfter ?? getRetryDelay(attempt)
                    );

                    continue;
                }

                // Current model exhausted.
                // Move to the next model.
                break;
            }

            // Other errors are generally not fixed by changing models.
            if (response.status === 400 ||
                response.status === 401 ||
                response.status === 403) {

                throw new Error(
                    `Gemini API error ${response.status}: ` +
                    detail.slice(0, 300)
                );
            }

            errors.push(
                `${model}: HTTP ${response.status}`
            );

            break;
        }
    }

    // All models exhausted.
    throw new Error(
        "All Gemini models are currently unavailable.\n\n" +
        errors.join("\n") +
        "\n\nPlease wait a little and try again."
    );
}


// ==========================================
// EXPONENTIAL BACKOFF
// ==========================================

function getRetryDelay(attempt) {

    const delay = Math.min(
        BASE_RETRY_DELAY_MS * (2 ** (attempt - 1)),
        MAX_RETRY_DELAY_MS
    );

    const jitter = Math.random() * 500;

    return delay + jitter;
}


function getRetryAfterMs(header) {

    if (!header) {
        return null;
    }

    const seconds = Number(header);

    if (Number.isFinite(seconds) && seconds >= 0) {

        return Math.min(
            seconds * 1000,
            MAX_RETRY_DELAY_MS
        );
    }

    const date = Date.parse(header);

    if (Number.isNaN(date)) {
        return null;
    }

    return Math.min(
        Math.max(date - Date.now(), 0),
        MAX_RETRY_DELAY_MS
    );
}


function sleep(ms) {

    return new Promise(resolve => {
        setTimeout(resolve, ms);
    });
}


// ==========================================
// PARSE AND VALIDATE FLASHCARDS
// ==========================================

function parseCards(text, notes) {

    const cleaned = text
        .replace(/^```(?:json)?\s*/, "")
        .replace(/\s*```$/, "")
        .trim();

    let parsed;

    try {

        parsed = JSON.parse(cleaned);

    } catch (error) {

        throw new Error(
            "Could not read the AI response. Please try again."
        );
    }

    if (!Array.isArray(parsed)) {

        throw new Error(
            "Unexpected AI response format."
        );
    }

    return parsed

        .filter(card =>
            card &&
            typeof card.question === "string" &&
            typeof card.answer === "string"
        )

        .filter(card =>
            card.question.trim() !== "" &&
            card.answer.trim() !== ""
        )

        .map(card => {

            const note =
                Number.isInteger(card.noteIndex)
                    ? notes[card.noteIndex]
                    : undefined;

            return {
                noteId: note ? note.id : null,

                timestamp: note
                    ? note.timestamp
                    : "",

                question: card.question.trim(),

                answer: card.answer.trim()
            };
        });
}
