// Mochi Notes: data layer over chrome.storage.local
// Every change runs through one queue, so two saves can't read the same old data and
// overwrite each other. In the extension there is exactly ONE store: it lives in the
// background worker, and every tab sends its changes there as messages (createClient below).
// A queue inside each tab would not be enough, because each tab would have its own queue.
// Reads go straight to chrome.storage.local. Everything stays in the browser.
//
// Data:
//   notes      [{ id, videoId, videoTitle, timestamp, seconds, text, tag, topic, createdAt, updatedAt }]
//   flashcards [{ id, videoId, videoTitle, noteId, question, answer, topic, source, box, nextReview,
//                 reviews, correct, lapses, lastResult, lastReviewed, createdAt, updatedAt }]
//   reviewLog  [{ cardId, at, result, due, boxBefore, boxAfter }]  (newest 3,000 kept)
//   summaries  { [videoId]: { summary, keyConcepts, revisionQuestions, reviewTopics, source, provider, model, generatedAt, editedAt, noteCount } }
//   pet        { xp, streak, lastStudyDay, noteXpDay, noteXpToday }
(function (root) {
    const MAX_LOG = 3000;
    const SOURCES = ["manual", "ai", "quick", "sample"];
    const SRS = root.MochiSRS || (typeof require === "function" ? require("./srs.js") : null);
    const Game = root.MochiGame || (typeof require === "function" ? require("./gamification.js") : null);

    function createStore(storage, options = {}) {
        const now = options.now || (() => Date.now());
        const newId = options.newId || (() => (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : `id-${Math.random().toString(36).slice(2)}-${Date.now()}`));
        let queue = Promise.resolve();

        // Runs fn(data) with the current values for `keys`; fn returns the values to write.
        function mutate(keys, fn) {
            const run = queue.then(async () => {
                const data = await storage.get(keys);
                const { write, result } = await fn(data);
                if (write && Object.keys(write).length) await storage.set(write);
                return result;
            });
            queue = run.catch(() => {}); // a failed change doesn't block later ones
            return run;
        }

        async function read(keys) {
            await queue; // wait for pending changes, so reads see them
            return storage.get(keys);
        }

        const clean = s => String(s || "").trim();

        // ---------- Notes ----------
        function addNote(fields) {
            const text = clean(fields.text);
            if (!text) return Promise.reject(new Error("A note needs some text."));
            const note = {
                id: newId(), videoId: fields.videoId, videoTitle: fields.videoTitle || "",
                timestamp: fields.timestamp || "0:00", seconds: Math.max(0, Math.floor(fields.seconds || 0)),
                text, tag: fields.tag || "none", topic: clean(fields.topic), createdAt: now(), updatedAt: now()
            };
            return mutate(["notes"], ({ notes = [] }) => ({ write: { notes: [...notes, note] }, result: note }));
        }

        // Saves a note and awards its XP in one step, so the daily XP cap holds across tabs.
        function addNoteWithXp(fields) {
            const text = clean(fields.text);
            if (!text) return Promise.reject(new Error("A note needs some text."));
            const t = now();
            const note = {
                id: newId(), videoId: fields.videoId, videoTitle: fields.videoTitle || "",
                timestamp: fields.timestamp || "0:00", seconds: Math.max(0, Math.floor(fields.seconds || 0)),
                text, tag: fields.tag || "none", topic: clean(fields.topic), createdAt: t, updatedAt: t
            };
            return mutate(["notes", "pet"], ({ notes = [], pet }) => {
                const current = pet || Game.emptyPet();
                const { xp } = Game.noteXp(text, current, t);
                const awarded = Game.award(current, xp, t, "note");
                return { write: { notes: [...notes, note], pet: awarded.pet }, result: { note, xp, ...awarded } };
            });
        }

        // Editing a note's topic also moves its flashcards to that topic.
        function updateNote(id, changes) {
            return mutate(["notes", "flashcards"], ({ notes = [], flashcards = [] }) => {
                const index = notes.findIndex(n => n.id === id);
                if (index === -1) throw new Error("That note no longer exists.");
                const patch = {};
                if ("text" in changes) {
                    const text = clean(changes.text);
                    if (!text) throw new Error("A note needs some text.");
                    patch.text = text;
                }
                if ("tag" in changes) patch.tag = changes.tag || "none";
                if ("topic" in changes) patch.topic = clean(changes.topic);
                const updated = { ...notes[index], ...patch, updatedAt: now() };
                const nextNotes = notes.slice();
                nextNotes[index] = updated;
                const write = { notes: nextNotes };
                if ("topic" in patch) {
                    write.flashcards = flashcards.map(c => c.noteId === id ? { ...c, topic: patch.topic, updatedAt: now() } : c);
                }
                return { write, result: updated };
            });
        }

        // Deleting a note also deletes the flashcards made from it (unless keepCards is true,
        // in which case they stay but lose their link to the note).
        function deleteNote(id, { keepCards = false } = {}) {
            return mutate(["notes", "flashcards"], ({ notes = [], flashcards = [] }) => {
                const linked = flashcards.filter(c => c.noteId === id);
                const nextCards = keepCards
                    ? flashcards.map(c => c.noteId === id ? { ...c, noteId: null } : c)
                    : flashcards.filter(c => c.noteId !== id);
                return {
                    write: { notes: notes.filter(n => n.id !== id), flashcards: nextCards },
                    result: { removedCards: keepCards ? 0 : linked.length }
                };
            });
        }

        // ---------- Flashcards ----------
        function makeCard(fields) {
            const question = clean(fields.question);
            const answer = clean(fields.answer);
            if (!question || !answer) throw new Error("A flashcard needs a question and an answer.");
            return {
                id: newId(), videoId: fields.videoId, videoTitle: fields.videoTitle || "", noteId: fields.noteId || null,
                question, answer, topic: clean(fields.topic),
                source: SOURCES.includes(fields.source) ? fields.source : "manual",
                box: 1, nextReview: now(), reviews: 0, correct: 0, lapses: 0, lastResult: null,
                createdAt: now(), updatedAt: now()
            };
        }

        // With requireNotes, cards whose note no longer exists (deleted in this or another tab
        // while the AI was writing) are skipped. Returns { saved, skipped }.
        function addCards(list, { requireNotes = false } = {}) {
            let cards;
            try { cards = list.map(makeCard); } catch (e) { return Promise.reject(e); }
            return mutate(["flashcards", "notes"], ({ flashcards = [], notes = [] }) => {
                const noteIds = new Set(notes.map(n => n.id));
                const saved = requireNotes ? cards.filter(c => noteIds.has(c.noteId)) : cards;
                return { write: { flashcards: [...flashcards, ...saved] }, result: { saved, skipped: cards.length - saved.length } };
            });
        }

        // Editing the text keeps the card's schedule. A substantial rewrite is the student's call.
        function updateCard(id, changes) {
            return mutate(["flashcards"], ({ flashcards = [] }) => {
                const index = flashcards.findIndex(c => c.id === id);
                if (index === -1) throw new Error("That flashcard no longer exists.");
                const patch = {};
                for (const field of ["question", "answer"]) {
                    if (field in changes) {
                        const value = clean(changes[field]);
                        if (!value) throw new Error("A flashcard needs a question and an answer.");
                        patch[field] = value;
                    }
                }
                if ("topic" in changes) patch.topic = clean(changes.topic);
                const updated = { ...flashcards[index], ...patch, edited: true, updatedAt: now() };
                const next = flashcards.slice();
                next[index] = updated;
                return { write: { flashcards: next }, result: updated };
            });
        }

        function deleteCard(id) {
            return mutate(["flashcards"], ({ flashcards = [] }) => ({ write: { flashcards: flashcards.filter(c => c.id !== id) }, result: true }));
        }

        // Merge = keep one card with the chosen question/answer, delete the other.
        // The kept card keeps the better-progressed schedule of the two.
        function mergeCards(keepId, removeId, merged) {
            return mutate(["flashcards"], ({ flashcards = [] }) => {
                const keep = flashcards.find(c => c.id === keepId);
                const remove = flashcards.find(c => c.id === removeId);
                if (!keep || !remove) throw new Error("One of those flashcards no longer exists.");
                const further = (remove.box || 1) > (keep.box || 1) ? remove : keep;
                const result = {
                    ...keep,
                    question: clean(merged.question) || keep.question,
                    answer: clean(merged.answer) || keep.answer,
                    box: further.box || 1, nextReview: further.nextReview,
                    reviews: (keep.reviews || 0) + (remove.reviews || 0),
                    correct: (keep.correct || 0) + (remove.correct || 0),
                    lapses: (keep.lapses || 0) + (remove.lapses || 0),
                    edited: true, updatedAt: now()
                };
                return {
                    write: { flashcards: flashcards.filter(c => c.id !== removeId).map(c => c.id === keepId ? result : c) },
                    result
                };
            });
        }

        // Grades a card against its CURRENT saved state and awards XP in the same step.
        // If another tab already graded this card, it is no longer due here: the grade is
        // logged as practice, the schedule doesn't change and no XP is given.
        function gradeCard(cardId, correct, mode = "due") {
            return mutate(["flashcards", "reviewLog", "pet"], ({ flashcards = [], reviewLog = [], pet }) => {
                const t = now();
                const index = flashcards.findIndex(c => c.id === cardId);
                if (index === -1) throw new Error("That flashcard no longer exists.");
                const { card, logEntry } = SRS.grade(flashcards[index], correct, t);
                const xp = mode === "due" ? Game.reviewXp(logEntry) : 0;
                const awarded = Game.award(pet || Game.emptyPet(), xp, t, "review");
                const next = flashcards.slice();
                next[index] = card;
                return {
                    write: { flashcards: next, reviewLog: [...reviewLog, logEntry].slice(-MAX_LOG), pet: awarded.pet },
                    result: { card, logEntry, xp, ...awarded }
                };
            });
        }

        // ---------- Summaries ----------
        function saveSummary(videoId, summary) {
            return mutate(["summaries"], ({ summaries = {} }) => ({ write: { summaries: { ...summaries, [videoId]: summary } }, result: summary }));
        }

        function deleteSummary(videoId) {
            return mutate(["summaries"], ({ summaries = {} }) => {
                const next = { ...summaries };
                delete next[videoId];
                return { write: { summaries: next }, result: true };
            });
        }

        // ---------- Small updates ----------
        function setRevisionStatus(noteId, status) {
            return mutate(["notes"], ({ notes = [] }) => ({
                write: { notes: notes.map(n => n.id === noteId ? { ...n, revisionStatus: status } : n) }, result: true
            }));
        }

        // YouTube sometimes shows the final title a moment after navigation; fix stored titles then.
        function backfillTitle(videoId, title) {
            return mutate(["notes", "flashcards"], ({ notes = [], flashcards = [] }) => {
                const stale = x => x.videoId === videoId && x.videoTitle !== title;
                if (!title || (!notes.some(stale) && !flashcards.some(stale))) return { write: null, result: false };
                return {
                    write: {
                        notes: notes.map(n => stale(n) ? { ...n, videoTitle: title } : n),
                        flashcards: flashcards.map(c => stale(c) ? { ...c, videoTitle: title } : c)
                    },
                    result: true
                };
            });
        }

        // Fills in fields added in this version for data saved by older versions.
        function migrate() {
            return mutate(["notes", "flashcards", "schemaVersion"], ({ notes = [], flashcards = [], schemaVersion }) => {
                if (schemaVersion >= 2) return { write: null, result: false };
                const titles = new Map(notes.map(n => [n.videoId, n.videoTitle]));
                return {
                    write: {
                        schemaVersion: 2,
                        notes: notes.map(n => ({ topic: "", updatedAt: n.createdAt || now(), ...n })),
                        flashcards: flashcards.map(c => ({
                            topic: "", reviews: c.lastReviewed ? 1 : 0, correct: c.status === "known" ? 1 : 0, lapses: c.status === "unknown" ? 1 : 0,
                            lastResult: c.status === "known" ? "good" : c.status === "unknown" ? "again" : null,
                            videoTitle: titles.get(c.videoId) || "", updatedAt: c.createdAt || now(), ...c,
                            source: SOURCES.includes(c.source) ? c.source : "manual",
                            box: c.box || 1
                        }))
                    },
                    result: true
                };
            });
        }

        return { mutate, read, addNote, addNoteWithXp, updateNote, deleteNote, addCards, updateCard, deleteCard, mergeCards, gradeCard, saveSummary, deleteSummary, setRevisionStatus, backfillTitle, migrate };
    }

    // ---------- One store for all tabs ----------
    // Operations a tab may ask the background store to run (plain data in, plain data out).
    const OPS = ["addNoteWithXp", "updateNote", "deleteNote", "addCards", "updateCard", "deleteCard", "mergeCards", "gradeCard", "saveSummary", "deleteSummary", "setRevisionStatus", "backfillTitle", "migrate"];

    // Background side: runs one requested operation on the single store.
    async function handleMessage(store, msg) {
        if (!msg || msg.type !== "STORE" || !OPS.includes(msg.op)) return { ok: false, error: "Unknown storage operation." };
        try {
            return { ok: true, result: await store[msg.op](...(msg.args || [])) };
        } catch (e) {
            return { ok: false, error: e.message };
        }
    }

    // Tab side: the same operations, sent as messages. `send` is chrome.runtime.sendMessage.
    function createClient(send) {
        const client = {};
        OPS.forEach(op => {
            client[op] = async (...args) => {
                let reply;
                try {
                    reply = await send({ type: "STORE", op, args });
                } catch (e) {
                    throw new Error("Mochi couldn't save. If the extension was just updated, refresh this tab.");
                }
                if (!reply) throw new Error("Mochi couldn't save. Refresh this tab and try again.");
                if (!reply.ok) throw new Error(reply.error);
                return reply.result;
            };
        });
        return client;
    }

    const api = { createStore, createClient, handleMessage, OPS, MAX_LOG, SOURCES };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.MochiStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
