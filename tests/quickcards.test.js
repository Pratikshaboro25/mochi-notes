const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../lib/quickcards.js");

test("definitions, is/means sentences and fill-in-the-blank", () => {
    assert.deepEqual(Q.quickCardFromNote({ text: "Ribosome: makes proteins" }), { question: "What is Ribosome?", answer: "makes proteins" });
    assert.deepEqual(Q.quickCardFromNote({ text: "Osmosis means movement of water across a membrane" }), { question: "What does Osmosis mean?", answer: "movement of water across a membrane" });
    const blank = Q.quickCardFromNote({ text: "F = ma links force mass and acceleration" });
    assert.match(blank.question, /^Fill in the blank: /);
    assert.equal(blank.answer, "acceleration");
    assert.equal(Q.quickCardFromNote({ text: "see this" }), null);
});

test("cards keep the note id, timestamp and topic", () => {
    const [c] = Q.quickCardsFromNotes([{ id: "n1", timestamp: "1:02", topic: "Cells", text: "Ribosome: makes proteins" }, { id: "n2", text: "hm" }]);
    assert.deepEqual([c.noteId, c.timestamp, c.topic], ["n1", "1:02", "Cells"]);
});
