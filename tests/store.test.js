const test = require("node:test");
const assert = require("node:assert/strict");
const { createStore, createClient, handleMessage } = require("../lib/store.js");

function memoryStorage(initial = {}) {
    const data = structuredClone(initial);
    return {
        data,
        async get(keys) {
            await new Promise(r => setTimeout(r, Math.random() * 3)); // uneven delays, like real storage
            const list = Array.isArray(keys) ? keys : [keys];
            return Object.fromEntries(list.filter(k => k in data).map(k => [k, structuredClone(data[k])]));
        },
        async set(obj) {
            await new Promise(r => setTimeout(r, Math.random() * 3));
            Object.assign(data, structuredClone(obj));
        }
    };
}

let n = 0;
const make = (storage) => createStore(storage, { newId: () => `id${++n}`, now: () => 1000 });

test("many quick saves at once are all kept (no lost updates)", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    await Promise.all(Array.from({ length: 25 }, (_, i) => store.addNote({ videoId: "v", text: `note ${i}`, seconds: i })));
    assert.equal(storage.data.notes.length, 25);
});

test("edit, topic change carries to cards, and delete cascades to cards", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    const note = await store.addNote({ videoId: "v", text: "Inertia: resists change", seconds: 3.7, topic: " Mechanics " });
    assert.equal(note.seconds, 3);
    assert.equal(note.topic, "Mechanics");
    await store.addCards([{ videoId: "v", noteId: note.id, question: "What is inertia?", answer: "Resisting change", topic: "Mechanics", source: "ai" }, { videoId: "v", noteId: "other", question: "Q2", answer: "A2" }]);
    await store.updateNote(note.id, { text: "Inertia: resists changes in motion", topic: "Newton's laws" });
    assert.equal(storage.data.flashcards[0].topic, "Newton's laws");
    await assert.rejects(store.updateNote(note.id, { text: "   " }), /needs some text/);
    const res = await store.deleteNote(note.id);
    assert.equal(res.removedCards, 1);
    assert.deepEqual(storage.data.flashcards.map(c => c.question), ["Q2"]);
});

test("cards: validation, edit keeps the schedule, delete, merge keeps the further schedule", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    await assert.rejects(store.addCards([{ question: "Q", answer: " " }]), /question and an answer/);
    const { saved: [a, b] } = await store.addCards([{ videoId: "v", question: "Define osmosis", answer: "Water moves across a membrane" }, { videoId: "v", question: "What is osmosis?", answer: "Movement of water" }]);
    assert.equal(a.source, "manual");
    storage.data.flashcards[1] = { ...storage.data.flashcards[1], box: 3, nextReview: 99999, reviews: 2 };
    const edited = await store.updateCard(a.id, { answer: "Water moves through a semi-permeable membrane" });
    assert.equal(edited.box, 1);
    assert.equal(edited.edited, true);
    const merged = await store.mergeCards(a.id, b.id, { question: "What is osmosis?", answer: "Water moving through a semi-permeable membrane" });
    assert.deepEqual([merged.box, merged.nextReview, merged.reviews], [3, 99999, 2]);
    assert.equal(storage.data.flashcards.length, 1);
    await store.deleteCard(a.id);
    assert.equal(storage.data.flashcards.length, 0);
});

test("grading saves the card, a capped log entry and XP in one step", async () => {
    const storage = memoryStorage({ flashcards: [{ id: "c", box: 1, nextReview: 0 }], reviewLog: Array.from({ length: 3000 }, (_, i) => ({ at: i })) });
    const store = make(storage);
    const r = await store.gradeCard("c", true, "due");
    assert.equal(storage.data.flashcards[0].box, 2);
    assert.equal(storage.data.reviewLog.length, 3000);
    assert.deepEqual([storage.data.reviewLog.at(-1).cardId, r.xp, storage.data.pet.xp], ["c", 2, 2]);
    await assert.rejects(store.gradeCard("missing", true), /no longer exists/);
});

// ---------- Several tabs ----------
// Each tab used to have its own store (and its own queue). This test shows why that isn't safe:
// two stores over the same storage, saving at the same moment, lose notes.
test("two separate stores over the same storage can lose saves (the bug being fixed)", async () => {
    let lost = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
        const storage = memoryStorage();
        const tabA = make(storage), tabB = make(storage);
        await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? tabA : tabB).addNote({ videoId: "v", text: `note ${i}` })));
        lost += 10 - storage.data.notes.length;
    }
    assert.ok(lost > 0, "expected some notes to be lost without a shared queue");
});

// Tabs now send changes to the one store in the background worker.
function backgroundWithTabs(storage, tabs) {
    const background = make(storage);
    const send = async msg => {
        await new Promise(r => setTimeout(r, Math.random() * 4)); // message delay differs per tab
        return handleMessage(background, JSON.parse(JSON.stringify(msg))); // messages carry plain data only
    };
    return Array.from({ length: tabs }, () => createClient(send));
}

test("saves from several tabs at once all survive", async () => {
    const storage = memoryStorage();
    const [tabA, tabB, tabC] = backgroundWithTabs(storage, 3);
    await Promise.all(Array.from({ length: 30 }, (_, i) => [tabA, tabB, tabC][i % 3].addNoteWithXp({ videoId: `v${i % 2}`, text: `note number ${i} from a tab` })));
    assert.equal(storage.data.notes.length, 30);
    assert.equal(storage.data.pet.xp, 10); // the daily note-XP cap holds across tabs
});

test("the same card reviewed in two tabs is scheduled and rewarded once", async () => {
    const storage = memoryStorage({ flashcards: [{ id: "c", box: 1, nextReview: 0 }] });
    const [tabA, tabB] = backgroundWithTabs(storage, 2);
    const results = await Promise.all([tabA.gradeCard("c", true, "due"), tabB.gradeCard("c", true, "due")]);
    assert.deepEqual(results.map(r => r.logEntry.due).sort(), [false, true]);
    assert.equal(storage.data.flashcards[0].box, 2);
    assert.equal(storage.data.pet.xp, 2);
    assert.equal(storage.data.reviewLog.filter(e => e.due).length, 1);
});

test("client: errors come back as errors; unknown operations are refused", async () => {
    const storage = memoryStorage();
    const [tab] = backgroundWithTabs(storage, 1);
    await assert.rejects(tab.addNoteWithXp({ videoId: "v", text: " " }), /needs some text/);
    assert.deepEqual(await handleMessage(make(storage), { type: "STORE", op: "mutate", args: [] }), { ok: false, error: "Unknown storage operation." });
    const dead = createClient(async () => { throw new Error("Extension context invalidated."); });
    await assert.rejects(dead.deleteCard("x"), /refresh this tab/);
});

test("AI cards whose note was deleted meanwhile are skipped", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    const keep = await store.addNote({ videoId: "v", text: "Kept note" });
    const gone = await store.addNote({ videoId: "v", text: "Deleted note" });
    await store.deleteNote(gone.id);
    const r = await store.addCards([{ videoId: "v", noteId: keep.id, question: "Q1", answer: "A1", source: "ai" }, { videoId: "v", noteId: gone.id, question: "Q2", answer: "A2", source: "ai" }], { requireNotes: true });
    assert.deepEqual([r.saved.length, r.skipped], [1, 1]);
    assert.deepEqual(storage.data.flashcards.map(c => c.question), ["Q1"]);
});

test("revision status and title backfill", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    const n = await store.addNote({ videoId: "v", videoTitle: "Old", text: "t" });
    await store.addCards([{ videoId: "v", videoTitle: "Old", noteId: n.id, question: "Q", answer: "A" }]);
    await store.setRevisionStatus(n.id, "mastered");
    assert.equal(await store.backfillTitle("v", "New"), true);
    assert.deepEqual([storage.data.notes[0].revisionStatus, storage.data.notes[0].videoTitle, storage.data.flashcards[0].videoTitle], ["mastered", "New", "New"]);
    assert.equal(await store.backfillTitle("v", "New"), false);
});

test("data from the previous version is migrated once", async () => {
    const storage = memoryStorage({
        notes: [{ id: "n", videoId: "v", videoTitle: "Optics", text: "t", createdAt: 5 }],
        flashcards: [{ id: "c", videoId: "v", noteId: "n", question: "q", answer: "a", status: "known", box: 3, lastReviewed: 7 }, { id: "d", videoId: "v", question: "q2", answer: "a2" }]
    });
    const store = make(storage);
    assert.equal(await store.migrate(), true);
    const [c, d] = storage.data.flashcards;
    assert.deepEqual([c.box, c.reviews, c.correct, c.lastResult, c.videoTitle, c.source, c.topic], [3, 1, 1, "good", "Optics", "manual", ""]);
    assert.deepEqual([d.box, d.reviews], [1, 0]);
    assert.equal(storage.data.notes[0].topic, "");
    assert.equal(await store.migrate(), false);
});

test("summaries are saved and removed per video", async () => {
    const storage = memoryStorage();
    const store = make(storage);
    await store.saveSummary("v1", { summary: { text: "s" } });
    await store.saveSummary("v2", { summary: { text: "t" } });
    await store.deleteSummary("v1");
    assert.deepEqual(Object.keys(storage.data.summaries), ["v2"]);
});
