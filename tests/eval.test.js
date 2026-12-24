// Checks that the AI evaluation harness scores replies correctly (fixture mode: no network, no model).
const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreFlashcards, scoreSummary, aggregate, main } = require("../eval/ai-eval.js");

const notes = [
    { id: "a", text: "Inertia: an object stays at rest or keeps moving unless a net force acts" },
    { id: "b", text: "Momentum p = mv is conserved when there is no external force" }
];

test("flashcard scoring counts valid, rejected, grounding flags and in-reply duplicates", () => {
    const r = scoreFlashcards(JSON.stringify({ cards: [
        { noteIndex: 0, question: "What does inertia mean?", answer: "An object stays at rest or keeps moving unless a net force acts", support: "stays at rest or keeps moving" },
        { noteIndex: 1, question: "What does inertia mean in physics?", answer: "Discovered by Galileo in Pisa in 1590", support: "invented quote" },
        { noteIndex: 5, question: "Q", answer: "A", support: "" }
    ] }), notes);
    assert.equal(r.status, "ok");
    assert.deepEqual([r.cardsReturned, r.cardsValid, r.cardValidity, r.coverage], [3, 2, 0.667, 1]);
    assert.equal(r.groundingFlagRate, 0.5);
    assert.equal(r.duplicateRate, 0.5);
    assert.equal(scoreFlashcards("not json", notes).status, "invalid-reply");
});

test("summary scoring and aggregation", () => {
    const s = scoreSummary(JSON.stringify({ summary: { text: "About inertia and momentum.", notes: [0, 1] }, keyConcepts: [{ text: "x", notes: [7] }], revisionQuestions: [], reviewTopics: [] }), notes);
    assert.deepEqual([s.itemsKept, s.itemsDropped, s.itemValidity], [1, 1, 0.5]);
    const agg = aggregate([
        { task: "flashcards", status: "ok", structuredValid: true, cardValidity: 1, coverage: 0.5, groundingFlagRate: 0, duplicateRate: 0, latencyMs: 900 },
        { task: "summary", status: "invalid-reply", structuredValid: false, latencyMs: 1500 },
        { task: "flashcards", status: "refused-before-request" }
    ]);
    assert.deepEqual([agg.requests, agg.structuredValidRate, agg.latencyMs.median, agg.latencyMs.max], [2, 0.5, 1500, 1500]);
});

test("fixture run is labelled as a functional check, not an AI quality result", async () => {
    const log = console.log;
    console.log = () => {};
    try {
        const result = await main(["--fixtures"]);
        assert.equal(result.kind, "fixture-functional-check");
        assert.match(result.warning, /say nothing about AI quality/);
        assert.ok(result.rows.some(r => r.status === "refused-before-request"));
        assert.ok(result.rows.some(r => r.status === "invalid-reply"));
    } finally {
        console.log = log;
    }
});
