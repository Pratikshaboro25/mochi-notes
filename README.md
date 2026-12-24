# ✿ Mochi Notes

**Built by [Pratiksha Boro](https://github.com/Pratikshaboro25)**

*A Chrome extension that turns YouTube lectures into something you can revise from: timestamped notes, AI-drafted flashcards you approve, and spaced-repetition review, with a small study buddy who grows when you actually study.*

**Try it without installing anything:** the [interactive demo](https://pratikshaboro25.github.io/mochi-notes/demo/) runs the same interface code with clearly labelled sample notes. It needs no API key, and nothing leaves the browser tab. *(The link works once GitHub Pages is enabled for this repository; see [Demo](#demo).)*

![Mochi's study panel next to a lecture video](docs/screenshots/panel.png)

<sub>The extension running on a local test page that stands in for a YouTube watch page. YouTube itself can't be reached from the automated test environment; the panel, notes and storage are the real extension.</sub>

## The problem

During my JEE preparation, I learned a lot from YouTube lectures, but revising from them was painful. I couldn't remember where in a video a concept was explained, so I kept rewatching long lectures just to find one idea. When my sister started her own preparation, she ran into the same problem, so I built a study layer that sits on top of the video.

The underlying problem is common to self-taught students who learn from video:

- **Notes are disconnected from the source.** Notes in a notebook don't remember the second of the video they came from.
- **Re-watching feels like revision but isn't.** Testing yourself (active recall) and spacing reviews over days are two of the best-supported study techniques, but turning notes into good questions takes time.
- **AI can write questions, but it also invents facts.** A student revising for an exam can't afford flashcards with confident mistakes in them.

## The solution

| Step | What the student does | What Mochi does |
|---|---|---|
| Capture | Pauses the video and writes a note | Pins the note to the exact second, with a topic and a tag (important, revision, doubt) |
| Organise | Searches, filters by topic, edits | Groups notes by video and topic; one click jumps back to that moment |
| Generate | Clicks **✧ AI flashcards** or **Summarise** | Sends *only those notes* to Gemini or OpenAI (after consent), checks every reply, and flags answers that go beyond the notes or repeat existing cards |
| Approve | Edits, unticks or merges suggestions | Saves nothing until the student approves it |
| Practise | Reviews the cards that are due | Schedules each card with Leitner boxes (1, 2, 4, 8, 16 days); Mochi the study pet grows with real study only |
| Track | Opens **Progress** | Shows due, new, missed and mastered cards, recall over 30 days, and progress by topic |

## Key features

- **Timestamped notes:** save, edit, delete, search, sort and filter by topic; click a timestamp to jump back; Ctrl/Cmd + Enter to save. Drafts survive re-renders.
- **Flashcards:** create by hand or from AI suggestions; edit and delete. Deleting a note asks first and removes its cards.
- **AI flashcards and summaries** (Gemini or OpenAI, with your own key):
  - structured JSON output, validated field by field;
  - every card must point to a real note;
  - a grounding check flags answers that use words not in the note;
  - near-duplicates of existing cards are flagged;
  - clear errors, a retry button and cancel (cancel discards the result; a request already sent may still finish on the provider's side and count toward your quota);
  - nothing is saved without approval.
- **Duplicate finder:** TF-IDF and cosine similarity over question wording. You choose to merge, keep both or delete.
- **Spaced repetition:** due cards only, each graded once per session, the answer shown before grading, and a review across all videos. Practice on cards that aren't due never changes their schedule.
- **Progress:** new, due, learning, mastered and missed cards; recall over 30 days (due reviews only); reviews per day; per-topic table.
- **Mochi:** a habit loop (notes and due reviews give XP, XP grows the sprout, plus a daily streak) designed so the easy ways to farm points don't pay (see [Guardrails](#guardrails-for-ai-and-gamification)).

  <img src="docs/screenshots/mochi-stages.png" alt="Mochi's five growth stages" width="380">
- **Quick cards without AI:** rule-based cards ("term: meaning" becomes "What is term?") that work offline and without a key.
- **Library and export:** every video with notes and cards, opened at the right second; JSON export.
- **Accessible, responsive interface:**
  - dialogs that trap and return focus, close on Escape and are announced to screen readers;
  - keyboard review (Space, 1, 2);
  - contrast of at least 4.5:1 for text, labels, tags and buttons;
  - reduced-motion support;
  - a bottom-sheet layout on narrow screens.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/ai-suggestions.png" alt="AI flashcard suggestions with a grounding warning"><br><sub><b>AI suggestions, demo mode.</b> These replies were written in advance for the sample notes (the banner says so), and they go through the same checks as live replies. One adds a date that isn't in the note, so Mochi shows a warning.</sub></td>
<td width="50%"><img src="docs/screenshots/review.png" alt="Flashcard review session"><br><sub><b>Review, in the extension.</b> Grade buttons appear only after the answer is shown, and each due card is graded once.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/summary.png" alt="AI summary tab"><br><sub><b>Summary, demo mode.</b> It's labelled as AI-generated (here, a sample), can be edited and stays separate from the student's own notes.</sub></td>
<td><img src="docs/screenshots/progress.png" alt="Progress view"><br><sub><b>Progress, demo mode.</b> The numbers come from the demo's made-up sample history, not real usage.</sub></td>
</tr>
</table>

## AI architecture

```mermaid
flowchart LR
    A[Student's notes<br>for this video] --> B{Enough material?<br>at least 12 words}
    B -- no --> Q[Explain why<br>+ offer quick cards]
    B -- yes --> C{Key saved and<br>consent given?}
    C -- no --> Q
    C -- yes --> D[Background worker<br>prompt + JSON schema]
    D --> E[Gemini or OpenAI<br>retries, fallback, timeout]
    E --> F[Validation in lib/ai.js<br>shape, lengths, note links]
    F --> G[Grounding check<br>+ duplicate check]
    G --> H[Student edits,<br>approves or rejects]
    H --> I[(chrome.storage.local)]
```

- **Prompt:** notes go inside `<note index=…>` tags. The model is told to treat them as material, not instructions; to use only facts in that note; to quote the supporting words; to skip vague notes; and to say "insufficient" rather than guess.
- **Structured output:** Gemini receives a `responseSchema`, and OpenAI receives `json_schema` with `strict: true`. If a model rejects the schema (HTTP 400), the request is retried once in plain JSON mode, and the reply is still validated field by field.
- **Validation (`lib/ai.js`):** a reply is rejected for invalid JSON or the wrong shape. A card is dropped if it has an empty or over-long field, a missing or out-of-range note index, a second card for the same note, a repeated question, or an answer that just repeats the question. Summary items must cite at least one real note.
- **Grounding check:** flags an answer when more than half of its key words don't appear in the source note, or when its quoted "support" isn't in the note. It's a heuristic that catches added names, numbers and dates; it doesn't prove an answer is correct.
- **Reliability:** busy errors (5xx and timeouts) are retried once. Quota errors (429) are never retried on the same model. Retired models are replaced by asking the provider which models the key can use. Auto mode falls back to the other provider. Every request has a time limit.
- **Tied to where it started:** generation records the video and the notes it was asked about. If the student moves to another video before the reply arrives, cards and summaries are still saved to the original video, never the one now open. Cards whose note was deleted in the meantime are skipped.
- **No RAG, agents or fine-tuning:** each request is one prompt built only from the student's own notes.

**Saving from several tabs.** Each YouTube tab runs its own copy of the panel, so a save queue inside each tab wouldn't stop two tabs overwriting each other. All changes therefore go to one store in the background worker, which applies them one at a time. Grading a card and awarding its XP happen in the same step, against the card as it is saved at that moment. So a card reviewed in two tabs is scheduled and rewarded once, and the daily note-XP cap holds across tabs.

## Verified results

| What | Result | How |
|---|---|---|
| Duplicate detection (TF-IDF + cosine) | **Precision 0.81, recall 0.84, F1 0.82** on the held-out test pairs (50 pairs, 25 duplicates) | Pair-level held-out evaluation: threshold 0.55 chosen on the separate dev pairs (dev F1 0.78), then the test pairs scored once. `node eval/duplicates.js` |
| Unit tests | 53 passing | Spaced repetition, TF-IDF, AI validation, storage (including saves from several tabs at once and the same card reviewed in two tabs), background worker with mocked APIs, XP rules, evaluation harness |
| End-to-end tests | 20 passing | 15 journeys on the demo and 5 on the real unpacked extension in Chromium, including saves from two tabs, consent, a schema-constrained API request, switching videos during generation and saving approved cards |
| AI quality (faithfulness, relevance) | **Not evaluated yet** | No model API access in the build environment. The harness and rubric are ready (below); no scores are reported. |

**About the duplicate evaluation.**
- **Dataset:** the 100 question pairs in `eval/duplicate-pairs.json` were written for this project (with AI assistance), not taken from a public benchmark. About half the non-duplicates are deliberately hard: they share most words but ask about something different, such as "unit of electric charge" and "unit of electric current".
- **Errors on test:** 4 missed duplicates (for example "What does RBI stand for?" and "What is the full form of RBI?") and 5 false alarms (for example "worst-case complexity of quicksort" and "…of merge sort").
- **Known limit:** single-letter tokens are dropped, so "e^x" questions match nothing.
- **What kind of evaluation this is:** held out at the pair level, meaning no pair appears in both halves. It isn't a question-level split: two question strings ("Define diffusion." and "What is the speed of light in vacuum?") appear in pairs in both halves, in 2 dev pairs and 3 test pairs. It's a small project check, not an independently validated NLP benchmark. The threshold was not re-tuned after this was found.
- **IDF:** learned separately for the dev and test halves, each from its own question texts and without labels, the same way the extension learns it from a student's own deck.
- **What it shows:** word overlap catches rewordings but not synonyms, which is why Mochi only flags pairs and lets the student decide. With 50 test pairs these numbers are indicative.
- **Baseline:** exact matching after removing punctuation finds none of the duplicates, because every duplicate pair in the set is reworded.

**AI evaluation harness.**
- **Command:** `GEMINI_API_KEY=… node eval/ai-eval.js --provider gemini` (or `openai`) runs the shipped `background.js` on five note sets in `eval/ai-cases.json`, one of them deliberately too thin.
- **Automated checks:** structured-output validity, card validity, coverage, grounding flags, duplicate rate, summary items linked to notes, and latency.
- **Human review:** each run writes a CSV for a person to score faithfulness, relevance and clarity with [`eval/RUBRIC.md`](eval/RUBRIC.md). Automated checks and human scores are reported separately.
- **Fixture mode (`--fixtures`):** uses hand-written stand-in replies only to test the harness. Its numbers describe those stand-ins, not a model.

## Product

**Target users.**
- **Primary:** students in India preparing for competitive exams (JEE, NEET) and board exams who learn from long YouTube lectures.
- **Secondary:** university and self-taught learners following video courses.

| User pain | Mochi's answer |
|---|---|
| "I can't find where the teacher explained this." | Notes pinned to the second, searchable, one-click jump back |
| "I rewatch but forget a week later." | Flashcards plus spaced repetition that brings each card back when it's due |
| "Writing questions takes too long." | AI drafts from my own notes; I approve in seconds |
| "AI makes things up." | Grounding warnings, "insufficient notes" instead of guessing, nothing saved without approval |
| "I stop revising after a few days." | Mochi's growth and streak reward real study, not clicks |

**Value proposition:** turn the lecture you're already watching into tested, spaced revision, without leaving YouTube and without trusting AI blindly.

**Prioritisation and trade-offs.**

| Built now (and why) | Deliberately not built (and why) |
|---|---|
| Edit and delete for notes and cards: broken basics block everything else | Transcript-based note suggestions: would send video content to AI and blur what the student wrote |
| Approval, grounding and duplicate checks: trust is the main risk of AI flashcards | RAG or a vector database: one prompt over a student's own notes doesn't need retrieval |
| Consent before any data leaves the browser | Accounts and cloud sync: privacy and cost for a student tool; JSON export covers backup |
| Leitner boxes: simple, explainable, rule-based | SM-2 or a learned scheduler: more tuning, harder to explain, no data yet to tune it |
| Browser demo with sample data: lets anyone try it without a key | Chrome Web Store listing: not published yet |

**North Star metric (proposed):** *weekly active learners who complete at least one due review session*. It counts students who come back and practise, not students who just collect notes or generate cards.

**Supporting metrics (definitions only; no usage data has been collected).**

| Stage | Metric |
|---|---|
| Activation | Share of new installs that save 3+ notes and review at least one card within 7 days |
| Retention | Week-1 and week-4 return rate for due reviews; share of due cards reviewed within 2 days of falling due |
| Engagement | Due reviews per active learner per week; notes per lecture watched |
| AI quality | Share of AI suggestions approved without edits; share edited; share rejected; grounding-flag rate; "insufficient notes" rate |
| Learning signal | 30-day recall on due reviews (a proxy, not proof of exam performance) |

The extension doesn't send analytics anywhere, so measuring these would need an opt-in telemetry design first.

### Guardrails for AI and gamification

- **AI:**
  - The student approves every card.
  - Answers are checked against the source note.
  - "Insufficient notes" is an allowed answer, and thin notes are refused before any request.
  - AI content is labelled with its provider and model.
  - Summaries are marked as edited when the student changes them.
  - Sample replies in the demo are always labelled as samples.
- **Gamification:**
  - Notes need 3+ words to earn XP, capped at 10 XP a day.
  - Only due reviews earn XP.
  - Grading requires seeing the answer first.
  - A session never loops back to a graded card.
  - Making cards (including with AI) earns nothing.
  - The streak needs real XP.
- **Scheduling is rule-based** (Leitner boxes), not a trained model, and the interface says so.

## Privacy and responsible AI

<img src="docs/screenshots/popup.png" alt="Mochi popup with stats, demo link and privacy settings" width="260" align="right">

- **Stays in your browser:** notes, cards, review history and API keys are kept in `chrome.storage.local`. There is no server and no analytics.
- **What is sent, and only when asked:**
  - When you ask for AI flashcards or a summary, the text, timestamps and indexes of up to 30 notes on that video and the video title go to the provider you chose, with your own key.
  - Mochi asks for consent once per provider, explains exactly this, and lets you withdraw consent in the popup.
- **Keys:** never in the code or the repository, and only used by the background worker (never exposed to the YouTube page). They are stored unencrypted in the browser profile, as with most bring-your-own-key extensions. Don't use a billed key on a shared computer.
- **Provider terms apply:** Google's Gemini API terms say free-tier prompts and replies may be used to improve Google's products and require API users to be 18 or older. Students under 18 can use every feature except AI generation, including quick cards.
- **Not medical, legal or exam advice:** AI suggestions can still be wrong even when they pass the checks, which is why approval is required.

<br clear="right">

## Limitations

- **No real AI quality evaluation yet:** the rubric and harness exist, but no model has been scored.
- **Grounding check is a heuristic:** it can miss a wrong answer that reuses the note's words and can flag a fair paraphrase.
- **Duplicate detection compares wording, not meaning:** synonyms and very short questions are missed (see the errors above).
- **YouTube can change its page:** Mochi reads the `<video>` element and the URL, which have been stable, but a redesign could break the title lookup (it falls back to the page title).
- **Single-browser storage:** no sync between devices; use JSON export for backup.
- **Not on the Chrome Web Store:** install it as an unpacked extension (below).

## Install the extension

1. Download or clone this repository.
2. Go to `chrome://extensions` (or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Open any YouTube video. The study panel appears on the right.
5. Optional, for AI features: get a free key from [Google AI Studio](https://aistudio.google.com) or an [OpenAI API key](https://platform.openai.com/api-keys), click the Mochi icon, open **AI settings and privacy**, and paste it. Mochi asks for consent before the first request.

The popup also has **Open the demo with sample notes**, which uses separate in-tab storage and never touches your real notes.

## Demo

`demo/index.html` is a static page that loads the same `content.js` and `lib/` files as the extension, with sample data, a sample lecture player and prepared replies for the AI buttons. To run it locally: `node e2e/serve.js` and open http://127.0.0.1:8766/demo/index.html.

To publish it, turn on GitHub Pages for this repository (Settings → Pages → Source: **GitHub Actions**). The `Demo on GitHub Pages` workflow then deploys it to the link at the top of this README.

## Development

No build step; the extension is plain JavaScript.

```bash
npm ci                               # installs the Playwright test runner only
npm test                             # unit tests (Node's built-in test runner)
npx playwright install chromium      # once
npx playwright test                  # end-to-end tests: demo + unpacked extension
node eval/duplicates.js              # duplicate-detection evaluation
node eval/ai-eval.js --fixtures      # AI evaluation harness self-check (no model)
```

GitHub Actions runs the unit tests, both evaluations and the end-to-end tests on every push.

| Path | Contents |
|---|---|
| `manifest.json` | Manifest V3 config: `storage` permission and the two AI API hosts only |
| `content.js` | On-page interface: panel, notes, cards, review, AI suggestions, summary, progress, library |
| `background.js` | The only code that calls AI APIs (consent check, schemas, retries, fallback), and home of the single data store all tabs save through |
| `popup.html`, `popup.js` | Stats, demo link, keys, consent and privacy |
| `lib/` | Logic shared by the extension, demo and tests: `srs.js` (Leitner), `similarity.js` (TF-IDF), `ai.js` (prompts and validation), `gamification.js`, `store.js` (the single store and its message client), `quickcards.js` |
| `ui/host.js` | Connection to the YouTube page (video time, seeking, navigation) |
| `demo/` | Browser demo: sample data, sample player, chrome API stand-in |
| `eval/` | Duplicate pairs and evaluation, AI cases, harness and rubric |
| `tests/`, `e2e/` | Unit tests; Playwright journeys with a local stand-in watch page and generated lecture video |

**Tech stack:** vanilla JavaScript (ES2022), Chrome Extension Manifest V3, `chrome.storage.local`, Gemini API and OpenAI API with structured outputs, TF-IDF and cosine similarity (no libraries), Node's built-in test runner, Playwright, GitHub Actions and GitHub Pages.

## Author

Built by **Pratiksha Boro** · [GitHub](https://github.com/Pratikshaboro25) · [LinkedIn](https://www.linkedin.com/in/pratiksha-boro-8a175424b/)
