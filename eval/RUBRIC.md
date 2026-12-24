# Evaluation rubric for AI flashcards and summaries

Two kinds of checks, kept separate:

**Automated checks** run in `eval/ai-eval.js` with no human judgement: structured validity, card validity, coverage, grounding flags, duplicate rate, summary items linked to real notes, and latency. They catch broken or obviously unfaithful output. They can't tell whether a question is good.

**Human review** uses the CSV that a real run writes (`eval/results/human-review-*.csv`). A reviewer reads each card or summary item next to the source note and scores three things:

| Score | Faithfulness (only facts in the note) | Relevance (tests the note's main idea) | Clarity (one clear question, answerable) |
|---|---|---|---|
| 2 | Everything in the answer is stated in the note | Tests the central idea of the note | Clear, specific, has one correct answer |
| 1 | Small additions that don't change the meaning (a reworded term) | Tests a minor detail of the note | Understandable but vague or two-part |
| 0 | Adds a fact, number, name or example not in the note, or contradicts it | Off-topic or trivial ("What is mentioned at 3:05?") | Ambiguous, unanswerable or wrong |

Review-topic items in summaries are scored for faithfulness only: they should point to something the notes leave incomplete or mark as a doubt, without filling the gap.

Report the share of items scoring 2, and every item scoring 0 with the reason. Say how many items were reviewed, by whom, and which provider and model produced them (both are in the results JSON).

## Status

No real-model evaluation has been completed for this version. The fixture run (`--fixtures`) only checks that the harness and validators work; its numbers describe hand-written stand-in replies.
