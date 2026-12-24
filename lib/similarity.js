// Mochi Notes: duplicate question detection with TF-IDF and cosine similarity
// Small and dependency-free, so it runs inside the extension with no server.
//
// 1. tokens(): lowercase words, drop question words and other very common words,
//    and trim a few English endings ("forces" -> "force", "moving" -> "mov") so
//    simple word-form changes still match.
// 2. TF-IDF: a word counts more if it is rare across the student's questions.
// 3. Cosine similarity between two questions' TF-IDF vectors: 1 = same words, 0 = none shared.
// A pair at or above the threshold is flagged as a possible duplicate. The student decides
// what to do; nothing is merged or deleted automatically.
(function (root) {
    // Chosen on the development half of the labelled pairs in eval/duplicate-pairs.json
    // (see eval/duplicates.mjs). The test half was not used to pick it.
    const DEFAULT_THRESHOLD = 0.55;

    const STOP = new Set((
        "a an the and or but if of to in on at by for with from as into onto than then that this these those " +
        "is are was were be been being am do does did done doing has have had having can could should would will shall may might must " +
        "what which who whom whose why how when where whats explain define describe state name give list write mention identify " +
        "it its it's they them their there here we our you your i me my he she his her not no yes " +
        "about between during after before over under up down out off again also only very so such some any each every both " +
        "meant mean means called term following one two"
    ).split(/\s+/));

    // Very light stemming: enough to match "forces"/"force" and "moving"/"moved"/"move".
    function stem(word) {
        let w = word;
        if (w.length > 4) {
            if (w.endsWith("ies")) w = w.slice(0, -3) + "y";
            else if (/(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
            else if (w.endsWith("ing") && w.length >= 6) w = w.slice(0, -3);
            else if (w.endsWith("ed") && w.length >= 5) w = w.slice(0, -2);
            else if (w.endsWith("ly") && w.length >= 5) w = w.slice(0, -2);
            else if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) w = w.slice(0, -1);
        } else if (w.length === 4 && w.endsWith("s") && !w.endsWith("ss")) {
            w = w.slice(0, -1);
        }
        if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
        return w;
    }

    function tokens(text) {
        return (String(text || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
            .filter(w => !STOP.has(w) && (w.length > 1 || /\d/.test(w)))
            .map(stem);
    }

    // Smoothed inverse document frequency (same form as scikit-learn's default).
    function buildIdf(docs) {
        const df = new Map();
        docs.forEach(doc => new Set(tokens(doc)).forEach(t => df.set(t, (df.get(t) || 0) + 1)));
        const n = docs.length;
        const idf = new Map();
        df.forEach((count, term) => idf.set(term, Math.log((1 + n) / (1 + count)) + 1));
        return { idf, unseen: Math.log(1 + n) + 1 }; // a word never seen gets the highest weight
    }

    function vector(text, model) {
        const tf = new Map();
        tokens(text).forEach(t => tf.set(t, (tf.get(t) || 0) + 1));
        const v = new Map();
        let norm = 0;
        tf.forEach((count, term) => {
            const w = count * (model.idf.get(term) ?? model.unseen);
            v.set(term, w);
            norm += w * w;
        });
        norm = Math.sqrt(norm);
        if (norm > 0) v.forEach((w, t) => v.set(t, w / norm));
        return v;
    }

    function cosine(a, b) {
        let dot = 0;
        const [small, large] = a.size <= b.size ? [a, b] : [b, a];
        small.forEach((w, t) => { if (large.has(t)) dot += w * large.get(t); });
        return dot;
    }

    // Similarity of two questions, with IDF learned from `corpus` (the student's questions).
    function similarity(q1, q2, corpus) {
        const model = buildIdf(corpus && corpus.length ? corpus : [q1, q2]);
        return cosine(vector(q1, model), vector(q2, model));
    }

    // For each candidate question, find the most similar existing question (and earlier
    // candidates in the same batch). Returns [{ index, matchIndex, matchText, matchSource, score, duplicate }].
    function findDuplicates(candidates, existing, options = {}) {
        const threshold = options.threshold ?? DEFAULT_THRESHOLD;
        const model = buildIdf([...existing, ...candidates]);
        const existingVecs = existing.map(q => vector(q, model));
        const candVecs = candidates.map(q => vector(q, model));
        return candidates.map((q, i) => {
            let best = { score: 0, matchIndex: -1, matchSource: null };
            existingVecs.forEach((v, j) => {
                const s = cosine(candVecs[i], v);
                if (s > best.score) best = { score: s, matchIndex: j, matchSource: "existing" };
            });
            for (let j = 0; j < i; j++) {
                const s = cosine(candVecs[i], candVecs[j]);
                if (s > best.score) best = { score: s, matchIndex: j, matchSource: "batch" };
            }
            const matchText = best.matchSource === "existing" ? existing[best.matchIndex]
                : best.matchSource === "batch" ? candidates[best.matchIndex] : null;
            return { index: i, ...best, matchText, score: Math.round(best.score * 1000) / 1000, duplicate: best.score >= threshold };
        });
    }

    // All pairs within one list at or above the threshold, most similar first (for the "find duplicates" view).
    function duplicatePairs(questions, options = {}) {
        const threshold = options.threshold ?? DEFAULT_THRESHOLD;
        const model = buildIdf(questions);
        const vecs = questions.map(q => vector(q, model));
        const pairs = [];
        for (let i = 0; i < vecs.length; i++) {
            for (let j = i + 1; j < vecs.length; j++) {
                const s = cosine(vecs[i], vecs[j]);
                if (s >= threshold) pairs.push({ i, j, score: Math.round(s * 1000) / 1000 });
            }
        }
        return pairs.sort((a, b) => b.score - a.score);
    }

    const api = { DEFAULT_THRESHOLD, STOP, stem, tokens, buildIdf, vector, cosine, similarity, findDuplicates, duplicatePairs };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.MochiSimilarity = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
