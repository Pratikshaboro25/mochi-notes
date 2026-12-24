// AI evaluation for flashcards and summaries.
//
// Real run (sends the note sets in eval/ai-cases.json to the provider; needs your own key):
//   GEMINI_API_KEY=... node eval/ai-eval.js --provider gemini
//   OPENAI_API_KEY=... node eval/ai-eval.js --provider openai
// It uses the extension's own background.js (prompts, schemas, retries) and lib/ai.js (validation),
// records the automated checks below, and writes a CSV for a person to score with eval/RUBRIC.md.
//
// Fixture run (no key, no network):
//   node eval/ai-eval.js --fixtures
// Uses hand-written stand-in replies to check that the harness and validators work.
// Its numbers describe those stand-ins, NOT any AI model, and must not be reported as AI quality.
//
// Automated checks (no human judgement):
//   structured validity  reply parsed as JSON in the expected shape
//   card validity        share of returned cards that passed every field check
//   coverage             valid cards / notes with at least 4 words (a completeness proxy)
//   grounding flags      share of cards whose answer mostly uses words not in the note, or whose
//                        "support" quote isn't in the note (a heuristic for unfaithful answers)
//   duplicate rate       share of cards flagged as near-duplicates of another card in the same reply
//   summary items kept   items linked to real notes / items returned
//   latency              time for the whole request, including retries
const fs = require("node:fs");
const path = require("node:path");
const AI = require("../lib/ai.js");
const { loadBackground } = require("./load-background.js");

const cases = JSON.parse(fs.readFileSync(path.join(__dirname, "ai-cases.json"), "utf8")).cases;
const outDir = path.join(__dirname, "results");

function substantive(notes) {
    return notes.filter(n => AI.wordCount(n.text) >= 4).length;
}

function round(x) { return x === null || Number.isNaN(x) ? null : Math.round(x * 1000) / 1000; }
function mean(list) { return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null; }

function scoreFlashcards(raw, notes) {
    let parsed;
    try { parsed = AI.parseFlashcards(raw, notes); } catch (e) { return { status: "invalid-reply", error: e.message, structuredValid: false }; }
    if (parsed.insufficient) return { status: "model-said-insufficient", reason: parsed.reason, structuredValid: true };
    const n = parsed.cards.length;
    const returned = n + parsed.rejected.length;
    return {
        status: "ok", structuredValid: true,
        cardsReturned: returned, cardsValid: n,
        cardValidity: returned ? round(n / returned) : null,
        rejectedReasons: parsed.rejected.map(r => r.reason),
        coverage: round(n / Math.max(1, substantive(notes))),
        groundingFlagRate: n ? round(parsed.cards.filter(c => c.grounding.flagged).length / n) : null,
        meanUnsupportedShare: round(mean(parsed.cards.map(c => c.grounding.unsupportedShare))),
        duplicateRate: n ? round(parsed.cards.filter(c => c.duplicate && c.duplicate.matchSource === "batch").length / n) : null,
        cards: parsed.cards.map(c => ({ noteId: c.noteId, question: c.question, answer: c.answer, support: c.support, groundingFlagged: c.grounding.flagged, unsupportedTerms: c.grounding.unsupportedTerms }))
    };
}

function scoreSummary(raw, notes) {
    let parsed;
    try { parsed = AI.parseSummary(raw, notes); } catch (e) { return { status: "invalid-reply", error: e.message, structuredValid: false }; }
    if (parsed.insufficient) return { status: "model-said-insufficient", reason: parsed.reason, structuredValid: true };
    const kept = 1 + parsed.keyConcepts.length + parsed.revisionQuestions.length + parsed.reviewTopics.length;
    return {
        status: "ok", structuredValid: true,
        itemsKept: kept, itemsDropped: parsed.dropped, itemValidity: round(kept / (kept + parsed.dropped)),
        summary: parsed.summary.text,
        keyConcepts: parsed.keyConcepts.map(i => i.text), revisionQuestions: parsed.revisionQuestions.map(i => i.text), reviewTopics: parsed.reviewTopics.map(i => i.text)
    };
}

function aggregate(rows) {
    const calls = rows.filter(r => r.status !== "refused-before-request");
    const ok = rows.filter(r => r.status === "ok");
    const pick = (task, key) => ok.filter(r => r.task === task && r[key] !== null && r[key] !== undefined).map(r => r[key]);
    return {
        requests: calls.length,
        structuredValidRate: calls.length ? round(calls.filter(r => r.structuredValid).length / calls.length) : null,
        flashcards: {
            meanCardValidity: round(mean(pick("flashcards", "cardValidity"))),
            meanCoverage: round(mean(pick("flashcards", "coverage"))),
            meanGroundingFlagRate: round(mean(pick("flashcards", "groundingFlagRate"))),
            meanDuplicateRate: round(mean(pick("flashcards", "duplicateRate")))
        },
        summaries: { meanItemValidity: round(mean(pick("summary", "itemValidity"))) },
        latencyMs: {
            median: (() => { const l = calls.map(r => r.latencyMs).filter(Number.isFinite).sort((a, b) => a - b); return l.length ? l[Math.floor(l.length / 2)] : null; })(),
            max: calls.map(r => r.latencyMs).filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0) || null
        }
    };
}

function csvCell(v) { return `"${String(v ?? "").replace(/"/g, '""')}"`; }

async function main(args = process.argv.slice(2)) {
    const useFixtures = args.includes("--fixtures");
    const provider = args.includes("--provider") ? args[args.indexOf("--provider") + 1] : null;
    if (!useFixtures && !provider) {
        console.log("Usage: node eval/ai-eval.js --fixtures | --provider gemini|openai (with GEMINI_API_KEY or OPENAI_API_KEY set)");
        process.exitCode = 2;
        return;
    }
    let bg = null;
    let fixtures = null;
    if (useFixtures) {
        fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "replies.json"), "utf8")).replies;
    } else {
        const key = provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY;
        if (!key) throw new Error(`Set ${provider === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY"} to run a real evaluation.`);
        ({ bg } = loadBackground({
            fetch,
            storage: {
                [provider === "gemini" ? "geminiApiKey" : "openaiApiKey"]: key,
                providerMode: provider,
                aiConsent: { version: 1, providers: { [provider]: Date.now() } }
            }
        }));
    }

    const rows = [];
    for (const c of cases) {
        for (const task of ["flashcards", "summary"]) {
            const base = { caseId: c.id, task, expect: c.expect };
            const check = AI.checkNotesSufficient(c.notes);
            if (!check.ok) { rows.push({ ...base, status: "refused-before-request", reason: check.reason }); continue; }
            let raw, meta = {};
            if (fixtures) {
                raw = fixtures[c.id] && fixtures[c.id][task];
                if (raw === undefined) continue;
            } else {
                try {
                    const r = await bg.generate(task, c.notes, c.videoTitle);
                    raw = r.text;
                    meta = { provider: r.provider, model: r.model, structuredMode: r.structured, latencyMs: r.latencyMs };
                } catch (e) {
                    rows.push({ ...base, status: "request-failed", error: e.message, structuredValid: false });
                    continue;
                }
            }
            const usable = check.notes.slice(0, AI.LIMITS.maxNotes);
            const score = task === "flashcards" ? scoreFlashcards(raw, usable) : scoreSummary(raw, usable);
            rows.push({ ...base, ...meta, ...score, raw });
        }
    }

    const kind = fixtures ? "fixture-functional-check" : "real-model";
    const result = {
        kind,
        warning: fixtures ? "Stand-in replies written by hand. These numbers test the harness only and say nothing about AI quality." : undefined,
        provider: provider || null,
        runAt: new Date().toISOString(),
        cases: cases.length,
        summary: aggregate(rows),
        rows
    };
    fs.mkdirSync(outDir, { recursive: true });
    const stamp = fixtures ? "fixtures" : `${provider}-${result.runAt.slice(0, 19).replace(/[:T]/g, "-")}`;
    const jsonPath = path.join(outDir, `ai-eval-${stamp}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2) + "\n");

    if (!fixtures) {
        // One row per card or summary item, with empty columns for a person to score (see eval/RUBRIC.md).
        const lines = [["case", "task", "kind", "question_or_text", "answer", "source_note", "faithfulness_0_2", "relevance_0_2", "clarity_0_2", "reviewer_notes"].map(csvCell).join(",")];
        rows.filter(r => r.status === "ok").forEach(r => {
            const notes = Object.fromEntries(cases.find(c => c.id === r.caseId).notes.map(n => [n.id, n.text]));
            if (r.task === "flashcards") r.cards.forEach(card => lines.push([r.caseId, r.task, "card", card.question, card.answer, notes[card.noteId], "", "", "", ""].map(csvCell).join(",")));
            else ["summary", "keyConcepts", "revisionQuestions", "reviewTopics"].forEach(k => [].concat(r[k]).forEach(t => lines.push([r.caseId, r.task, k, t, "", "", "", "", "", ""].map(csvCell).join(","))));
        });
        fs.writeFileSync(path.join(outDir, `human-review-${stamp}.csv`), lines.join("\n") + "\n");
    }
    console.log(`${kind}: ${path.relative(process.cwd(), jsonPath)}`);
    console.log(JSON.stringify(result.summary, null, 2));
    if (fixtures) console.log("Fixture mode: these numbers describe hand-written stand-in replies, not an AI model.");
    return result;
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { main, scoreFlashcards, scoreSummary, aggregate };
