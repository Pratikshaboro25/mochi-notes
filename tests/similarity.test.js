const test = require("node:test");
const assert = require("node:assert/strict");
const Sim = require("../lib/similarity.js");

test("tokens drop question words and trim simple endings", () => {
    assert.deepEqual(Sim.tokens("What are Newton's forces doing?"), ["newton", "forc"]);
    assert.deepEqual(Sim.tokens(""), []);
    assert.deepEqual(["force", "forces", "move", "moved", "moving", "boxes", "studies", "osmosis", "class"].map(Sim.stem),
        ["forc", "forc", "mov", "mov", "mov", "box", "study", "osmosis", "class"]);
});

test("identical wording scores 1, unrelated questions score 0", () => {
    const corpus = ["What is inertia?", "Define osmosis.", "What is inertia?"];
    assert.ok(Math.abs(Sim.similarity("What is inertia?", "What is inertia?", corpus) - 1) < 1e-9);
    assert.equal(Sim.similarity("What is inertia?", "Define osmosis.", corpus), 0);
});

test("reworded question about the same idea is flagged; a related but different one is not", () => {
    const existing = ["What does Newton's first law say about motion?", "What is the unit of electric charge?", "Why is the sky blue?"];
    const [dup, notDup] = Sim.findDuplicates(["State Newton's first law of motion.", "What is the unit of electric current?"], existing, { threshold: Sim.DEFAULT_THRESHOLD });
    assert.equal(dup.duplicate, true);
    assert.equal(dup.matchText, existing[0]);
    assert.ok(notDup.score < dup.score);
});

test("duplicates inside one batch are compared too", () => {
    const res = Sim.findDuplicates(["What is photosynthesis?", "Define photosynthesis."], []);
    assert.equal(res[1].matchSource, "batch");
    assert.equal(res[1].duplicate, true);
});

test("duplicatePairs lists only pairs at or above the threshold, most similar first", () => {
    const pairs = Sim.duplicatePairs(["What is osmosis?", "Define osmosis", "What is inertia?"], { threshold: 0.5 });
    assert.deepEqual(pairs.map(p => [p.i, p.j]), [[0, 1]]);
});

test("empty and symbol-only questions don't crash and match nothing", () => {
    const res = Sim.findDuplicates(["???", ""], ["What is inertia?"]);
    assert.deepEqual(res.map(r => r.duplicate), [false, false]);
});
