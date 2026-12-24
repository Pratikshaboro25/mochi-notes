// Evaluates duplicate flashcard detection on eval/duplicate-pairs.json.
//   node eval/duplicates.js          -> prints results and writes eval/results/duplicates.json
// Steps:
//   1. On the DEV pairs, try thresholds 0.05 to 0.95 and pick the one with the best F1
//      (ties go to the higher threshold, which flags fewer cards).
//   2. Score the TEST pairs once at that threshold.
// IDF is learned separately for each split from that split's questions only, without labels, as
// the extension does with a student's own questions. A simple baseline (identical text after
// lower-casing and removing punctuation) is reported for comparison.
//
// This is a held-out evaluation at the PAIR level: no pair appears in both halves. It is not a
// question-level split: a few question strings appear in both halves (listed in the output as
// sharedQuestions). It is a small project check, not an independently validated NLP benchmark.
const fs = require("node:fs");
const path = require("node:path");
const Sim = require("../lib/similarity.js");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "duplicate-pairs.json"), "utf8"));
const split = name => data.pairs.filter(p => p.split === name);

function scores(pairs) {
    const corpus = pairs.flatMap(p => [p.q1, p.q2]);
    const model = Sim.buildIdf(corpus);
    return pairs.map(p => ({ ...p, score: Sim.cosine(Sim.vector(p.q1, model), Sim.vector(p.q2, model)) }));
}

function metrics(pairs, predict) {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    pairs.forEach(p => {
        const yes = predict(p);
        if (yes && p.label === 1) tp++; else if (yes) fp++; else if (p.label === 1) fn++; else tn++;
    });
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    const r = x => Math.round(x * 1000) / 1000;
    return { pairs: pairs.length, tp, fp, fn, tn, precision: r(precision), recall: r(recall), f1: r(f1) };
}

const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const exact = p => norm(p.q1) === norm(p.q2);

const dev = scores(split("dev"));
const test = scores(split("test"));

const grid = [];
for (let t = 0.05; t <= 0.951; t += 0.05) {
    const threshold = Math.round(t * 100) / 100;
    grid.push({ threshold, ...metrics(dev, p => p.score >= threshold) });
}
const best = grid.reduce((a, b) => (b.f1 > a.f1 || (b.f1 === a.f1 && b.threshold > a.threshold) ? b : a));
const chosen = best.threshold;

const questionsIn = pairs => new Set(pairs.flatMap(p => [p.q1, p.q2]));
const devQuestions = questionsIn(dev);
const sharedQuestions = [...questionsIn(test)].filter(q => devQuestions.has(q)).sort();

const errors = test
    .filter(p => (p.score >= chosen) !== (p.label === 1))
    .map(p => ({ q1: p.q1, q2: p.q2, label: p.label, score: Math.round(p.score * 1000) / 1000, error: p.label === 1 ? "missed duplicate" : "false alarm" }));

const result = {
    dataset: { dev: dev.length, test: test.length, devDuplicates: dev.filter(p => p.label).length, testDuplicates: test.filter(p => p.label).length },
    method: "TF-IDF (word unigrams, stop words removed, light stemming) + cosine similarity",
    idf: "Learned separately from each split's question texts, without labels",
    evaluationType: "Held-out at the pair level (no pair in both halves); not a question-level split and not an independently validated benchmark",
    sharedQuestions: { count: sharedQuestions.length, questions: sharedQuestions, testPairsUsingThem: test.filter(p => sharedQuestions.includes(p.q1) || sharedQuestions.includes(p.q2)).length },
    chosenThreshold: chosen,
    thresholdInCode: Sim.DEFAULT_THRESHOLD,
    dev: { atChosen: best, grid },
    test: { tfidf: metrics(test, p => p.score >= chosen), exactMatchBaseline: metrics(test, exact) },
    testErrors: errors
};

fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "results", "duplicates.json"), JSON.stringify(result, null, 2) + "\n");
console.log(`Threshold chosen on dev: ${chosen} (dev F1 ${best.f1}); threshold in lib/similarity.js: ${Sim.DEFAULT_THRESHOLD}`);
console.log("Test, TF-IDF:", result.test.tfidf);
console.log("Test, exact-match baseline:", result.test.exactMatchBaseline);
console.log(`Question strings in both dev and test pairs: ${sharedQuestions.length} (${sharedQuestions.join("; ")}), used in ${result.sharedQuestions.testPairsUsingThem} test pairs`);
console.log(`Test errors: ${errors.length}`);
errors.forEach(e => console.log(`  ${e.error} (${e.score}): "${e.q1}" | "${e.q2}"`));
if (chosen !== Sim.DEFAULT_THRESHOLD) {
    console.error("lib/similarity.js DEFAULT_THRESHOLD does not match the threshold chosen on dev.");
    process.exitCode = 1;
}
