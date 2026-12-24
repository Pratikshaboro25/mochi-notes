// Mochi Notes: spaced repetition (Leitner boxes)
// Rule-based scheduling, not a trained model. Every card sits in a box from 1 to 5.
// - A DUE card graded "Got it" moves up one box; "Again" sends it back to box 1.
// - The next review date depends only on the box: 1, 2, 4, 8 or 16 days later,
//   counted from the start of today, so a card is due from midnight on that day.
// - Practising a card that is NOT due is logged but never changes its box or date,
//   so extra practice can't push a card further away than it has earned.
(function (root) {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const MAX_BOX = 5;
    const BOX_INTERVAL_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
    const RECALL_WINDOW_DAYS = 30;

    function startOfDay(ms) {
        const d = new Date(ms);
        d.setHours(0, 0, 0, 0);
        return d.getTime();
    }

    function addDays(ms, days) {
        const d = new Date(startOfDay(ms));
        d.setDate(d.getDate() + days); // calendar days, safe across daylight-saving changes
        return d.getTime();
    }

    function dayKey(ms) {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function isDue(card, now) {
        return (card.nextReview || 0) <= now; // cards from older versions have no date, so they count as due
    }

    function isNew(card) {
        return !card.reviews; // never graded on a due review
    }

    // Returns { card, logEntry }. The input card is not modified.
    function grade(card, correct, now) {
        const due = isDue(card, now);
        const boxBefore = card.box || 1;
        const logEntry = {
            cardId: card.id, at: now, result: correct ? "good" : "again",
            due, boxBefore, boxAfter: boxBefore
        };
        if (!due) {
            return { card: { ...card, lastPractised: now }, logEntry };
        }
        const box = correct ? Math.min(boxBefore + 1, MAX_BOX) : 1;
        logEntry.boxAfter = box;
        return {
            card: {
                ...card,
                box,
                reviews: (card.reviews || 0) + 1,
                correct: (card.correct || 0) + (correct ? 1 : 0),
                lapses: (card.lapses || 0) + (correct ? 0 : 1),
                lastResult: correct ? "good" : "again",
                lastReviewed: now,
                nextReview: addDays(now, BOX_INTERVAL_DAYS[box])
            },
            logEntry
        };
    }

    // Which bucket a card is in right now (used for counts and filters).
    function state(card, now) {
        if (isNew(card)) return "new";
        if (isDue(card, now)) return "due";
        if ((card.box || 1) >= MAX_BOX) return "mastered";
        return "learning";
    }

    // Review queue: due cards first (lowest box first, then oldest due date), each card once.
    function dueQueue(cards, now) {
        return cards
            .filter(c => isDue(c, now))
            .sort((a, b) => (a.box || 1) - (b.box || 1) || (a.nextReview || 0) - (b.nextReview || 0));
    }

    function recallRate(entries) {
        const scored = entries.filter(e => e.due);
        if (scored.length === 0) return null;
        return scored.filter(e => e.result === "good").length / scored.length;
    }

    // Counts used by the progress view and popup. Recall uses due reviews only (practice is excluded).
    function summarise(cards, log, now) {
        const since = now - RECALL_WINDOW_DAYS * DAY_MS;
        const recent = (log || []).filter(e => e.at >= since);
        const counts = { total: cards.length, new: 0, due: 0, learning: 0, mastered: 0, struggling: 0 };
        cards.forEach(c => {
            counts[state(c, now)] += 1;
            if (c.lastResult === "again") counts.struggling += 1;
        });
        // A new card is also due (it is due from the moment it's created).
        counts.dueIncludingNew = cards.filter(c => isDue(c, now)).length;
        return { ...counts, recall30d: recallRate(recent), reviews30d: recent.filter(e => e.due).length };
    }

    // Per-topic progress. Cards without a topic are grouped as "No topic".
    function byTopic(cards, log, now) {
        const groups = new Map();
        cards.forEach(c => {
            const topic = (c.topic || "").trim() || "No topic";
            if (!groups.has(topic)) groups.set(topic, []);
            groups.get(topic).push(c);
        });
        const since = now - RECALL_WINDOW_DAYS * DAY_MS;
        return [...groups.entries()].map(([topic, list]) => {
            const ids = new Set(list.map(c => c.id));
            const entries = (log || []).filter(e => ids.has(e.cardId) && e.at >= since);
            const s = summarise(list, [], now);
            return {
                topic, cards: list.length, due: s.dueIncludingNew, mastered: s.mastered,
                struggling: s.struggling, recall30d: recallRate(entries)
            };
        }).sort((a, b) => b.due - a.due || a.topic.localeCompare(b.topic));
    }

    const api = { DAY_MS, MAX_BOX, BOX_INTERVAL_DAYS, RECALL_WINDOW_DAYS, startOfDay, addDays, dayKey, isDue, isNew, grade, state, dueQueue, recallRate, summarise, byTopic };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.MochiSRS = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
