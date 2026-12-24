// User journeys on the browser demo. The demo runs the same interface code as the extension
// (content.js + lib/), with sample data and prepared replies instead of live AI.
const { test, expect } = require("@playwright/test");

const panel = page => page.locator("#yt-notes-box");
const dialog = page => page.locator(".ytn-modal[role=dialog]").last(); // the newest dialog is on top

async function open(page) {
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("/demo/index.html");
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator(".ytn-note").first()).toBeVisible();
    return errors;
}

const stored = (page, key) => page.evaluate(k => window.MochiChrome.storage.local.get(k).then(r => r[k]), key);

test("demo is clearly labelled and loads without errors", async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator(".pill", { hasText: "No live AI" })).toBeVisible();
    await expect(panel(page).locator(".ytn-banner-demo")).toContainText("sample notes");
    await expect(page.locator("#ytn-due-badge")).toHaveText("2 due here · 3 total");
    expect(errors).toEqual([]);
});

test("capture, search, jump to, edit and delete a timestamped note", async ({ page }) => {
    await open(page);
    await page.locator("#seek").fill("200");
    const input = page.locator("#ytn-note-input");
    await input.fill("Weight is the force of gravity on a mass, W = mg");
    await panel(page).getByLabel("Topic", { exact: true }).fill("Gravity");
    await page.keyboard.press("Control+Enter");
    const note = panel(page).locator(".ytn-note", { hasText: "W = mg" });
    await expect(note).toContainText("3:20");
    await expect(note.locator(".ytn-chip-topic")).toHaveText("Gravity");

    await page.locator("#ytn-search").fill("gravity");
    await expect(panel(page).locator(".ytn-note")).toHaveCount(1);
    await page.locator("#ytn-search").fill("");

    await page.locator("#seek").fill("0");
    await note.getByRole("button", { name: "Jump to 3:20" }).click();
    await expect(page.locator("#clock")).toHaveText(/^3:20/);

    await note.getByRole("button", { name: /Edit note/ }).click();
    await dialog(page).getByLabel("Note text").fill("Weight is the gravitational force on a mass: W = mg");
    await dialog(page).getByRole("button", { name: "Save changes" }).click();
    await expect(panel(page).locator(".ytn-note", { hasText: "gravitational force" })).toBeVisible();

    await panel(page).locator(".ytn-note", { hasText: "gravitational force" }).getByRole("button", { name: /Delete note/ }).click();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await expect(panel(page).locator(".ytn-note", { hasText: "gravitational force" })).toHaveCount(0);
});

test("deleting a note asks first and removes its flashcards too", async ({ page }) => {
    await open(page);
    const before = (await stored(page, "flashcards")).length;
    const note = panel(page).locator(".ytn-note", { hasText: "Third law" });
    await expect(note).toContainText("1 card");
    await note.getByRole("button", { name: /Delete note/ }).click();
    await expect(dialog(page)).toContainText("and the 1 flashcard made from it");
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await expect(panel(page).locator(".ytn-note", { hasText: "Third law" })).toHaveCount(0);
    expect((await stored(page, "flashcards")).length).toBe(before - 1);
});

test("review: due cards only, answer before grading, each card graded once, then done", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Review cards (3)" }).click();
    await dialog(page).getByRole("button", { name: "This video (2 due)" }).click();
    await expect(dialog(page)).toContainText("Due · 1 of 2");
    const grade = dialog(page).getByRole("button", { name: "Got it" });
    await expect(grade).toBeHidden();
    await page.keyboard.press("2"); // grading before seeing the answer does nothing
    await expect(dialog(page)).toContainText("Due · 1 of 2");
    await page.keyboard.press(" ");
    await expect(grade).toBeVisible();
    await page.keyboard.press("2");
    await page.keyboard.press("2"); // a quick second press can't grade the next card blind
    await expect(dialog(page)).toContainText("Due · 2 of 2");
    await dialog(page).getByRole("button", { name: "Show answer" }).click();
    await dialog(page).getByRole("button", { name: "Again" }).click();
    await expect(dialog(page)).toContainText("Session done");
    await expect(dialog(page)).toContainText("knew 1 · again 1");
    const log = await stored(page, "reviewLog");
    expect(log.slice(-2).map(e => [e.due, e.result])).toEqual([[true, "good"], [true, "again"]]);
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.locator("#ytn-due-badge")).toHaveText("1 due on other videos");
});

test("practice when nothing is due doesn't change the schedule or earn XP", async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
        const { flashcards } = await window.MochiChrome.storage.local.get("flashcards");
        const later = Date.now() + 5 * 864e5;
        await window.MochiChrome.storage.local.set({ flashcards: flashcards.map(c => ({ ...c, nextReview: later })) });
    });
    await page.reload();
    const before = { cards: await stored(page, "flashcards"), pet: await stored(page, "pet") };
    await panel(page).getByRole("button", { name: "Review cards" }).click();
    await expect(dialog(page)).toContainText("All caught up");
    await dialog(page).getByRole("button", { name: /Practise/ }).click();
    await page.keyboard.press(" ");
    await page.keyboard.press("2");
    const after = { cards: await stored(page, "flashcards"), pet: await stored(page, "pet") };
    expect(after.cards.map(c => [c.box, c.nextReview])).toEqual(before.cards.map(c => [c.box, c.nextReview]));
    expect(after.pet.xp).toBe(before.pet.xp);
});

test("AI flashcards: labelled samples, checks shown, student edits and approves before saving", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("button", { name: "✧ AI flashcards" }).click();
    await expect(dialog(page).locator(".ytn-banner-demo")).toContainText("not live AI");
    const rows = dialog(page).locator(".ytn-suggestion");
    await expect(rows).toHaveCount(4);
    const airbag = rows.filter({ hasText: "airbags" });
    await expect(airbag.locator(".ytn-warn")).toContainText("aren't in your note");
    await expect(airbag.locator(".ytn-warn")).toContainText("1973");
    const recap = rows.filter({ hasText: "Recap" });
    await expect(recap.locator(".ytn-info")).toContainText("an existing card");
    await expect(recap.getByRole("checkbox")).not.toBeChecked(); // duplicates start unticked: the student decides

    await airbag.getByRole("checkbox").uncheck();
    const friction = rows.filter({ hasText: "Friction acts" });
    await friction.getByLabel("Question").fill("Which way does friction act?");
    await expect(dialog(page).getByRole("button", { name: "Save 2 cards" })).toBeEnabled();
    await dialog(page).getByRole("button", { name: "Save 2 cards" }).click();

    const cards = await stored(page, "flashcards");
    const saved = cards.filter(c => c.source === "sample" && c.createdAt > Date.now() - 60000);
    expect(saved.map(c => c.question).sort()).toEqual(["Which way does friction act?", "Why does the same force accelerate a smaller mass more?"]);
    expect(saved.every(c => c.topic)).toBe(true);
});

test("notes the demo has no prepared reply for get an honest message and quick cards instead", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Cell Organelles" }).click();
    await page.locator("#seek").fill("330");
    await page.locator("#ytn-note-input").fill("Golgi body: packages and ships proteins made in the rough ER");
    await panel(page).getByRole("button", { name: "Save note" }).click();
    await panel(page).getByRole("button", { name: "✧ AI flashcards" }).click();
    await expect(dialog(page).locator("[role=alert]")).toContainText("Live AI isn't available in the demo");
    await dialog(page).getByRole("button", { name: "Make quick cards (no AI)" }).click();
    await expect(dialog(page).locator(".ytn-banner-demo")).toContainText("no AI");
    await expect(dialog(page).locator(".ytn-suggestion", { hasText: "Golgi" }).getByLabel("Question")).toHaveValue("What is Golgi body?");
});

test("summary is labelled, editable and deletable", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("tab", { name: "Summary" }).click();
    await panel(page).getByRole("button", { name: "✧ Summarise my notes" }).click();
    const block = panel(page).locator(".ytn-ai-block");
    await expect(block).toContainText("Sample summary (demo)");
    await expect(block).toContainText("Needs more review");
    await panel(page).getByRole("button", { name: "Edit" }).click();
    await dialog(page).getByLabel("Summary", { exact: true }).fill("My own wording of the summary.");
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await expect(block).toContainText("edited by you");
    await expect(block).toContainText("My own wording");
    await panel(page).getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await expect(panel(page).getByRole("button", { name: "✧ Summarise my notes" })).toBeVisible();
});

test("manual card warns about a near-duplicate; duplicate finder merges", async ({ page }) => {
    await open(page);
    await panel(page).locator(".ytn-note", { hasText: "Recap" }).getByRole("button", { name: /Make a flashcard/ }).click();
    await dialog(page).getByLabel("Question").fill("What does inertia say an object does when no net force is acting on it?");
    await dialog(page).getByRole("button", { name: "Save flashcard" }).click();
    await expect(dialog(page)).toContainText("looks like an existing card");
    await dialog(page).getByRole("button", { name: "Save anyway" }).click();
    await panel(page).getByRole("tab", { name: "Cards" }).click();
    const count = await panel(page).locator(".ytn-card-item").count();
    await panel(page).getByRole("button", { name: "Find duplicates" }).click();
    await expect(dialog(page)).toContainText("word match");
    await dialog(page).getByRole("button", { name: "Merge into A" }).first().click();
    await page.keyboard.press("Escape");
    await expect(panel(page).locator(".ytn-card-item")).toHaveCount(count - 1);
});

test("progress, library and keyboard-accessible dialogs", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("button", { name: "Progress" }).click();
    await expect(dialog(page)).toContainText("recall, last 30 days");
    await expect(dialog(page).locator("table")).toContainText("Cell biology");
    await expect(dialog(page)).toContainText("rule-based Leitner boxes");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);

    const library = panel(page).getByRole("button", { name: "Library" });
    await library.click();
    await expect(dialog(page)).toContainText("2 videos with notes");
    await dialog(page).getByRole("button", { name: /Cell Organelles/ }).click();
    await expect(dialog(page)).toContainText("Mitochondria");
    await page.keyboard.press("Escape");
    await expect(library).toBeFocused(); // focus goes back where it was
});

test("short notes don't earn XP", async ({ page }) => {
    await open(page);
    const before = (await stored(page, "pet")).xp;
    await page.locator("#ytn-note-input").fill("ok");
    await panel(page).getByRole("button", { name: "Save note" }).click();
    await expect(panel(page).locator(".ytn-note-main").getByText("ok", { exact: true })).toBeVisible();
    expect((await stored(page, "pet")).xp).toBe(before);
});

test("fits a phone-sized screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const box = await panel(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
});

// ---------- Moving to another video while the AI is writing ----------
const switchVideo = (page, id) => page.evaluate(v => window.MochiHost.openVideoAt(v, 0), id);

test("AI flashcards stay with the video they started on, even after switching videos", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("button", { name: "✧ AI flashcards" }).click();
    await expect(dialog(page)).toContainText("Reading your");
    await expect(dialog(page)).toContainText("Cancel discards the result");
    await switchVideo(page, "demo-cells"); // e.g. the browser's back button while the dialog is open
    await expect(dialog(page).locator(".ytn-banner-demo")).toContainText("These are for “Sample lecture: Newton's Laws of Motion”");
    await dialog(page).getByRole("button", { name: /^Save \d+ cards?$/ }).click();
    const cards = await stored(page, "flashcards");
    const fresh = cards.filter(c => c.createdAt > Date.now() - 60000);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every(c => c.videoId === "demo-newton")).toBe(true);
});

test("a summary is saved to the video it started on", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("tab", { name: "Summary" }).click();
    await panel(page).getByRole("button", { name: "✧ Summarise my notes" }).click();
    await switchVideo(page, "demo-cells");
    await expect(page.locator(".ytn-toast")).toContainText("Summary ready for “Sample lecture: Newton's Laws of Motion”");
    const summaries = await stored(page, "summaries");
    expect(Object.keys(summaries)).toEqual(["demo-newton"]);
    await expect(panel(page).getByRole("button", { name: "✧ Summarise my notes" })).toBeVisible(); // the other video still has none
});

test("cards for notes deleted while the AI was writing are not saved", async ({ page }) => {
    await open(page);
    await panel(page).getByRole("button", { name: "✧ AI flashcards" }).click();
    await expect(dialog(page)).toContainText("Reading your");
    // Another tab deletes the friction note while the request is in flight.
    await page.evaluate(async () => {
        const { notes } = await window.MochiChrome.storage.local.get("notes");
        await window.MochiChrome.storage.local.set({ notes: notes.filter(n => n.id !== "s-n7") });
    });
    const friction = dialog(page).locator(".ytn-suggestion", { hasText: "Friction acts" });
    await expect(friction.getByRole("checkbox")).toBeChecked();
    await dialog(page).getByRole("button", { name: /^Save \d+ cards?$/ }).click();
    await expect(page.locator(".ytn-toast")).toContainText("1 card skipped");
    const cards = await stored(page, "flashcards");
    expect(cards.some(c => c.noteId === "s-n7")).toBe(false);
});
