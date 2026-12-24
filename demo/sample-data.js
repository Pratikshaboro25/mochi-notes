// Mochi Notes demo: sample data. Every item here was written by hand for the demo and is
// labelled "sample" in the interface. Dates are set relative to when the demo opens.
(function () {
    const DAY = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const start = new Date(now); start.setHours(0, 0, 0, 0);
    const day = n => start.getTime() + n * DAY;

    const V1 = { id: "demo-newton", title: "Sample lecture: Newton's Laws of Motion" };
    const V2 = { id: "demo-cells", title: "Sample lecture: Cell Organelles" };

    const note = (id, v, timestamp, seconds, text, topic, tag, ago) => ({
        id, videoId: v.id, videoTitle: v.title, timestamp, seconds, text, topic, tag,
        createdAt: now - ago * DAY, updatedAt: now - ago * DAY
    });
    const notes = [
        note("s-n1", V1, "0:45", 45, "Inertia: an object stays at rest or keeps moving in a straight line at constant speed unless a net external force acts on it", "Newton's laws", "important", 6),
        note("s-n2", V1, "2:10", 130, "First law is also called the law of inertia. Mass is the measure of inertia", "Newton's laws", "none", 6),
        note("s-n3", V1, "3:30", 210, "Second law F = ma. The same force gives a smaller mass a bigger acceleration", "Newton's laws", "revision", 6),
        note("s-n4", V1, "5:05", 305, "Third law: forces come in equal and opposite pairs that act on different bodies, so they don't cancel", "Newton's laws", "none", 5),
        note("s-n5", V1, "6:40", 400, "Momentum p = mv. Total momentum stays the same when no external force acts", "Momentum", "important", 5),
        note("s-n6", V1, "8:15", 495, "Impulse = force × time = change in momentum. Why airbags increase the stopping time", "Momentum", "doubt", 1),
        note("s-n7", V1, "9:50", 590, "Friction acts opposite to the direction of motion", "Friction", "none", 0),
        note("s-n11", V1, "11:20", 680, "Recap: with no net force an object keeps moving at constant speed in a straight line (inertia)", "Newton's laws", "revision", 0),
        note("s-n8", V2, "1:20", 80, "Mitochondria make ATP through cellular respiration", "Cell biology", "none", 9),
        note("s-n9", V2, "3:05", 185, "Ribosomes: site of protein synthesis, free in cytoplasm or on rough ER", "Cell biology", "important", 9),
        note("s-n10", V2, "4:40", 280, "Lysosomes contain digestive enzymes and break down waste", "Cell biology", "none", 9)
    ];

    const card = (id, v, noteId, question, answer, topic, extra) => ({
        id, videoId: v.id, videoTitle: v.title, noteId, question, answer, topic, source: "sample",
        box: 1, nextReview: day(0), reviews: 0, correct: 0, lapses: 0, lastResult: null,
        createdAt: now - 6 * DAY, updatedAt: now - 6 * DAY, ...extra
    });
    const flashcards = [
        card("s-c1", V1, "s-n1", "What does inertia say an object does when no net force acts on it?", "It stays at rest or keeps moving in a straight line at constant speed.", "Newton's laws", { box: 3, nextReview: day(0), reviews: 3, correct: 3, lastResult: "good", lastReviewed: day(-4) }),
        card("s-c2", V1, "s-n2", "What is the measure of an object's inertia?", "Its mass.", "Newton's laws", { box: 5, nextReview: day(9), reviews: 5, correct: 5, lastResult: "good", lastReviewed: day(-7) }),
        card("s-c3", V1, "s-n4", "Why don't action and reaction forces cancel each other?", "They act on different bodies.", "Newton's laws", { box: 1, nextReview: day(0), reviews: 2, correct: 1, lapses: 1, lastResult: "again", lastReviewed: day(-1) }),
        card("s-c4", V1, "s-n5", "When is total momentum conserved?", "When no external force acts.", "Momentum", { box: 2, nextReview: day(1), reviews: 1, correct: 1, lastResult: "good", lastReviewed: day(-1) }),
        card("s-c5", V2, "s-n8", "How do mitochondria make ATP?", "Through cellular respiration.", "Cell biology", { box: 2, nextReview: day(-1), reviews: 2, correct: 1, lapses: 1, lastResult: "good", lastReviewed: day(-3) }),
        card("s-c6", V2, "s-n9", "Where does protein synthesis happen?", "At ribosomes, free in the cytoplasm or on rough ER.", "Cell biology", { box: 4, nextReview: day(3), reviews: 4, correct: 4, lastResult: "good", lastReviewed: day(-5) })
    ];

    // A short made-up review history so the progress view has something to show.
    const reviewLog = [];
    const pattern = [[-13, 3, 2], [-12, 2, 2], [-10, 4, 3], [-9, 2, 2], [-7, 5, 4], [-6, 3, 3], [-5, 2, 1], [-4, 4, 4], [-3, 3, 2], [-1, 4, 3]];
    pattern.forEach(([d, total, good]) => {
        for (let i = 0; i < total; i++) {
            const c = flashcards[(i + d + 20) % flashcards.length];
            reviewLog.push({ cardId: c.id, at: day(d) + (9 + i) * 3600 * 1000, result: i < good ? "good" : "again", due: true, boxBefore: 1, boxAfter: i < good ? 2 : 1 });
        }
    });

    const k = d => { const x = new Date(day(d)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
    const pet = { xp: 64, streak: 3, lastStudyDay: k(-1), noteXpDay: k(-1), noteXpToday: 4 };

    window.MochiSampleData = { videos: [V1, V2], data: { schemaVersion: 2, notes, flashcards, reviewLog, summaries: {}, pet } };

    // Prepared replies for the demo's AI buttons. They go through the same validation code as real
    // replies. One suggestion repeats an existing card and one adds a fact that isn't in the note,
    // to show the duplicate and "check this" warnings.
    window.MochiSampleReplies = {
        flashcards: {
            "s-n3": { question: "Why does the same force accelerate a smaller mass more?", answer: "Because F = ma: for a fixed force, acceleration is larger when mass is smaller.", support: "The same force gives a smaller mass a bigger acceleration" },
            "s-n11": { question: "What does inertia say an object does when no net force acts on it?", answer: "It keeps moving at constant speed in a straight line.", support: "keeps moving at constant speed in a straight line" },
            "s-n6": { question: "How do airbags reduce injury in a crash?", answer: "They increase stopping time so the force is smaller; they were first fitted to cars in 1973.", support: "Why airbags increase the stopping time" },
            "s-n7": { question: "In which direction does friction act?", answer: "Opposite to the direction of motion.", support: "opposite to the direction of motion" }
        },
        summary: {
            summary: { text: "The notes cover Newton's three laws of motion, momentum and its conservation, impulse, and the direction of friction.", notes: ["s-n1", "s-n3", "s-n4", "s-n5", "s-n7"] },
            keyConcepts: [
                { text: "Inertia: objects keep their state of motion unless a net external force acts; mass measures inertia", notes: ["s-n1", "s-n2"] },
                { text: "F = ma: the same force gives a smaller mass more acceleration", notes: ["s-n3"] },
                { text: "Action–reaction pairs act on different bodies, so they don't cancel", notes: ["s-n4"] },
                { text: "Momentum p = mv is conserved when no external force acts", notes: ["s-n5"] }
            ],
            revisionQuestions: [
                { text: "Why does a smaller mass accelerate more under the same force?", notes: ["s-n3"] },
                { text: "Why don't action and reaction forces cancel?", notes: ["s-n4"] },
                { text: "When is total momentum conserved?", notes: ["s-n5"] }
            ],
            reviewTopics: [
                { text: "Impulse and airbags is marked as a doubt: the notes don't yet explain how a longer stopping time reduces the force", notes: ["s-n6"] }
            ]
        }
    };
})();
