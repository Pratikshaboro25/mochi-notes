// Mochi Notes: quick cards (rule-based, no AI, works offline)
// A fallback when no AI is available. Builds simple cards from the note's own words:
//   "Ribosome: makes proteins"       -> Q: What is Ribosome?    A: makes proteins
//   "Mitochondria is the powerhouse" -> Q: What is Mitochondria? A: the powerhouse
//   anything else with 4+ words      -> fill in the blank, hiding the longest key word
// Formulas with "=" are not treated as definitions ("F = ma" becomes fill-in-the-blank).
(function (root) {
    const STOP_WORDS = new Set(["about", "after", "also", "because", "before", "being", "between", "could", "every", "from", "have", "into", "only", "other", "should", "some", "such", "than", "that", "their", "them", "then", "there", "these", "they", "this", "those", "very", "were", "what", "when", "where", "which", "while", "with", "would", "your"]);

    function quickCardFromNote(note) {
        const text = String(note.text || "").trim().replace(/\s+/g, " ");
        const split = text.match(/^([^=]{2,60}?)\s*(?::|→|->|—| - )\s*(.{3,})$/);
        if (split) return { question: `What is ${split[1].trim()}?`, answer: split[2].trim() };
        const verb = text.match(/^(.{2,50}?)\s+(is|are|means)\s+(.{3,})$/i);
        if (verb) {
            const v = verb[2].toLowerCase();
            const lead = v === "are" ? "What are" : v === "means" ? "What does" : "What is";
            const tail = v === "means" ? " mean?" : "?";
            return { question: `${lead} ${verb[1].trim()}${tail}`, answer: verb[3].trim() };
        }
        const words = text.split(" ");
        if (words.length < 4) return null;
        const key = words
            .map(w => w.replace(/[^\p{L}\p{N}-]/gu, ""))
            .filter(w => w.length >= 4 && !STOP_WORDS.has(w.toLowerCase()))
            .sort((a, b) => b.length - a.length)[0];
        if (!key) return null;
        return { question: `Fill in the blank: ${text.replace(key, "_____")}`, answer: key };
    }

    function quickCardsFromNotes(notes) {
        return notes
            .map(note => {
                const card = quickCardFromNote(note);
                return card ? { ...card, noteId: note.id, timestamp: note.timestamp, topic: note.topic || "" } : null;
            })
            .filter(Boolean);
    }

    const api = { quickCardFromNote, quickCardsFromNotes };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.MochiQuick = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
