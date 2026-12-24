const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/srs.js");

const at = (s) => new Date(s).getTime();

test("a due card moves up one box and comes back after the box interval, from the start of the day", () => {
    const now = at("2026-12-10T21:30:00");
    const { card, logEntry } = S.grade({ id: "c", box: 1, nextReview: 0 }, true, now);
    assert.equal(card.box, 2);
    assert.equal(card.nextReview, at("2026-12-12T00:00:00"));
    assert.equal(card.reviews, 1);
    assert.equal(card.correct, 1);
    assert.deepEqual([logEntry.due, logEntry.boxBefore, logEntry.boxAfter], [true, 1, 2]);
});

test("Again sends a due card to box 1 and counts a lapse", () => {
    const { card } = S.grade({ id: "c", box: 4, nextReview: 0, reviews: 3, lapses: 0 }, false, at("2026-12-10T10:00:00"));
    assert.equal(card.box, 1);
    assert.equal(card.lapses, 1);
    assert.equal(card.lastResult, "again");
    assert.equal(card.nextReview, at("2026-12-11T00:00:00"));
});

test("box 5 is the ceiling and waits 16 days", () => {
    const { card } = S.grade({ id: "c", box: 5, nextReview: 0 }, true, at("2026-12-01T09:00:00"));
    assert.equal(card.box, 5);
    assert.equal(card.nextReview, at("2026-12-17T00:00:00"));
});

test("practising a card that is not due changes neither its box nor its date", () => {
    const before = { id: "c", box: 3, nextReview: at("2026-12-20T00:00:00"), reviews: 2 };
    const { card, logEntry } = S.grade(before, true, at("2026-12-10T10:00:00"));
    assert.equal(card.box, 3);
    assert.equal(card.nextReview, before.nextReview);
    assert.equal(card.reviews, 2);
    assert.equal(logEntry.due, false);
});

test("states, queue order and summary counts", () => {
    const now = at("2026-12-10T10:00:00");
    const cards = [
        { id: "new", box: 1, nextReview: now - 1 },
        { id: "due-b3", box: 3, nextReview: now - 5, reviews: 2 },
        { id: "due-b1", box: 1, nextReview: now - 1000, reviews: 1, lastResult: "again" },
        { id: "learning", box: 2, nextReview: now + S.DAY_MS, reviews: 1 },
        { id: "mastered", box: 5, nextReview: now + 3 * S.DAY_MS, reviews: 5 }
    ];
    assert.deepEqual(cards.map(c => S.state(c, now)), ["new", "due", "due", "learning", "mastered"]);
    assert.deepEqual(S.dueQueue(cards, now).map(c => c.id), ["due-b1", "new", "due-b3"]);
    const log = [
        { cardId: "due-b1", at: now - 1000, result: "good", due: true },
        { cardId: "due-b1", at: now - 900, result: "again", due: true },
        { cardId: "learning", at: now - 800, result: "good", due: false }, // practice: excluded
        { cardId: "x", at: now - 40 * S.DAY_MS, result: "again", due: true } // outside 30 days
    ];
    const s = S.summarise(cards, log, now);
    assert.equal(s.new, 1); assert.equal(s.due, 2); assert.equal(s.mastered, 1); assert.equal(s.struggling, 1);
    assert.equal(s.dueIncludingNew, 3);
    assert.equal(s.recall30d, 0.5);
    assert.equal(S.recallRate([]), null);
});

test("topic progress groups cards and handles missing topics", () => {
    const now = at("2026-12-10T10:00:00");
    const rows = S.byTopic([
        { id: "a", topic: "Optics", box: 5, nextReview: now + S.DAY_MS, reviews: 4 },
        { id: "b", topic: "Optics", box: 1, nextReview: 0 },
        { id: "c", topic: "", box: 1, nextReview: now + S.DAY_MS, reviews: 1 }
    ], [{ cardId: "a", at: now - 10, result: "good", due: true }], now);
    const optics = rows.find(r => r.topic === "Optics");
    assert.deepEqual([optics.cards, optics.due, optics.mastered, optics.recall30d], [2, 1, 1, 1]);
    assert.ok(rows.some(r => r.topic === "No topic"));
});
