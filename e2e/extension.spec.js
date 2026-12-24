// Tests the real unpacked extension (manifest, content scripts, background worker, popup).
// YouTube and the AI APIs can't be reached from the test environment, so requests to
// youtube.com are answered with a local stand-in watch page (e2e/site/watch.html, with a
// generated lecture video), and requests to the Gemini API are answered with a recorded-shape
// test reply. Everything else (storage, consent, validation, saving) is the shipped code.
const { test, expect, chromium } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SHIPPED = ["manifest.json", "background.js", "content.js", "popup.html", "popup.js", "lib", "ui", "icons", "demo"];

let context, extensionId, geminiCalls;

test.beforeAll(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-ext-"));
    const ext = path.join(dir, "extension");
    SHIPPED.forEach(item => fs.cpSync(path.join(ROOT, item), path.join(ext, item), { recursive: true }));
    context = await chromium.launchPersistentContext(path.join(dir, "profile"), {
        headless: true,
        // Extensions need full Chromium (new headless), not the lightweight headless shell.
        ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chromium" }),
        viewport: { width: 1440, height: 900 },
        args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
    });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker");
    extensionId = worker.url().split("/")[2];

    await context.route("https://www.youtube.com/**", route => {
        const url = new URL(route.request().url());
        if (url.pathname === "/e2e-assets/lecture.mp4") {
            // Answer byte-range requests so the video is seekable, like a real video server.
            const video = fs.readFileSync(path.join(__dirname, "site", "lecture.mp4"));
            const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || "");
            if (!range) return route.fulfill({ status: 200, body: video, headers: { "Content-Type": "video/mp4", "Accept-Ranges": "bytes" } });
            const start = Number(range[1]);
            const end = range[2] ? Number(range[2]) : video.length - 1;
            return route.fulfill({
                status: 206, body: video.subarray(start, end + 1),
                headers: { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${video.length}` }
            });
        }
        return route.fulfill({ path: path.join(__dirname, "site", "watch.html"), contentType: "text/html" });
    });
    geminiCalls = [];
    await context.route("https://generativelanguage.googleapis.com/**", async route => {
        const body = JSON.parse(route.request().postData() || "{}");
        geminiCalls.push(body);
        const prompt = body.contents[0].parts[0].text;
        const indexes = [...prompt.matchAll(/<note index="(\d+)"/g)].map(m => Number(m[1]));
        // Test reply in Gemini's response shape: one card per note, plus one invalid card that must be dropped.
        const questions = ["Why does a smaller mass accelerate more under the same force?", "Why don't action and reaction forces cancel?"];
        const cards = indexes.map(i => ({ noteIndex: i, question: questions[i] || `Question ${i}?`, answer: "Test answer taken from the note.", support: "" }));
        cards.push({ noteIndex: 99, question: "Card for a note that doesn't exist?", answer: "Should be dropped.", support: "" });
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ insufficient: false, reason: "", cards }) }] } }] }) });
    });
});

test.afterAll(async () => { if (context) await context.close(); });

async function watchPage() {
    const page = await context.newPage();
    page.on("console", m => { if (process.env.DEBUG_E2E) console.log("[page]", m.type(), m.text()); });
    page.on("pageerror", e => { if (process.env.DEBUG_E2E) console.log("[pageerror]", e.message); });
    await page.goto("https://www.youtube.com/watch?v=testvideo01");
    await expect(page.locator("#yt-notes-box")).toBeVisible({ timeout: 15000 });
    await page.waitForFunction(() => document.querySelector("video").readyState >= 1);
    return page;
}

async function addNote(page, seconds, text) {
    await page.evaluate(s => new Promise(resolve => {
        const v = document.querySelector("video");
        v.addEventListener("seeked", resolve, { once: true });
        v.currentTime = s;
    }), seconds);
    await page.locator("#ytn-note-input").fill(text);
    await page.locator("#yt-notes-box").getByRole("button", { name: "Save note" }).click();
    await expect(page.locator("#yt-notes-box .ytn-note", { hasText: text.slice(0, 20) })).toBeVisible();
}

test("manifest is Manifest V3 and every referenced file exists", () => {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    expect(m.manifest_version).toBe(3);
    const files = [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons), ...m.content_scripts.flatMap(c => c.js)];
    files.forEach(f => expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true));
    expect(m.permissions).toEqual(["storage"]);
});

test("panel appears on a watch page, notes capture the video time and persist after reload", async () => {
    const page = await watchPage();
    await addNote(page, 207, "Second law F = ma: the same force gives a smaller mass a bigger acceleration");
    await addNote(page, 312, "Third law forces act on different bodies so they don't cancel");
    await expect(page.locator(".ytn-note", { hasText: "Second law" })).toContainText("3:27");
    await page.reload();
    await expect(page.locator(".ytn-note")).toHaveCount(2, { timeout: 15000 });
    await page.locator(".ytn-note", { hasText: "Third law" }).getByRole("button", { name: "Jump to 5:12" }).click();
    expect(Math.round(await page.evaluate(() => document.querySelector("video").currentTime))).toBe(312);
    await page.close();
});

test("saves from two tabs at the same moment are all kept", async () => {
    const [tabA, tabB] = [await watchPage(), await watchPage()];
    const before = await tabA.locator(".ytn-note").count();
    for (let i = 0; i < 5; i++) {
        await tabA.locator("#ytn-note-input").fill(`Tab A note ${i} about momentum conservation`);
        await tabB.locator("#ytn-note-input").fill(`Tab B note ${i} about impulse and force`);
        await Promise.all([
            tabA.locator("#yt-notes-box").getByRole("button", { name: "Save note" }).click(),
            tabB.locator("#yt-notes-box").getByRole("button", { name: "Save note" }).click()
        ]);
        await expect(tabA.locator("#ytn-note-input")).toHaveValue("");
        await expect(tabB.locator("#ytn-note-input")).toHaveValue("");
    }
    await expect(tabA.locator(".ytn-note")).toHaveCount(before + 10);
    await expect(tabB.locator(".ytn-note")).toHaveCount(before + 10);
    // Tidy up so the next test starts from the two notes it expects.
    for (const text of ["Tab A", "Tab B"]) {
        while (await tabA.locator(".ytn-note", { hasText: text }).count()) {
            await tabA.locator(".ytn-note", { hasText: text }).first().getByRole("button", { name: /Delete note/ }).click();
            await tabA.locator(".ytn-modal").getByRole("button", { name: "Delete" }).click();
            await expect(tabA.locator(".ytn-modal")).toHaveCount(0);
        }
    }
    await tabA.close();
    await tabB.close();
});

test("AI flashcards need a key, then consent; nothing is sent before that", async () => {
    const page = await watchPage();
    await page.locator("#yt-notes-box").getByRole("button", { name: "✧ AI flashcards" }).click();
    await expect(page.locator(".ytn-modal")).toContainText("No AI key is set up");
    await page.keyboard.press("Escape");
    expect(geminiCalls.length).toBe(0);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.locator("#geminiApiKey").fill("test-key-not-real-0123456789");
    await popup.locator("#saveGeminiKey").click();
    await expect(popup.locator("#geminiKeyStatus")).toContainText("Gemini key saved");
    await expect(popup.locator("#consentStatus")).toContainText("Not agreed yet");

    await page.locator("#yt-notes-box").getByRole("button", { name: "✧ AI flashcards" }).click();
    const consent = page.locator(".ytn-modal", { hasText: "Before Mochi sends your notes" });
    await expect(consent).toContainText("Google Gemini");
    await consent.getByRole("button", { name: "Not now" }).click();
    await expect(page.locator(".ytn-modal")).toContainText("Nothing was sent");
    expect(geminiCalls.length).toBe(0);
    await page.keyboard.press("Escape");

    await page.locator("#yt-notes-box").getByRole("button", { name: "✧ AI flashcards" }).click();
    await consent.getByRole("checkbox").check();
    await consent.getByRole("button", { name: "Agree and continue" }).click();
    const rows = page.locator(".ytn-suggestion");
    await expect(rows).toHaveCount(2, { timeout: 20000 });
    await expect(page.locator(".ytn-modal .ytn-banner")).toContainText("Drafted by Google Gemini");
    await expect(page.locator(".ytn-modal .ytn-banner")).toContainText("1 suggestion failed Mochi's checks");
    expect(geminiCalls.length).toBe(1);
    const sent = geminiCalls[0];
    expect(sent.generationConfig.responseMimeType).toBe("application/json");
    expect(sent.generationConfig.responseSchema.type).toBe("OBJECT");
    expect(sent.contents[0].parts[0].text).toContain("Newton's Laws of Motion | Class 11 Physics");

    await rows.first().getByLabel("Question").fill("Why does a lighter object accelerate more under the same force?");
    await page.locator(".ytn-modal").getByRole("button", { name: "Save 2 cards" }).click();
    await page.locator("#yt-notes-box").getByRole("tab", { name: "Cards" }).click();
    await expect(page.locator(".ytn-card-item")).toHaveCount(2);
    await expect(page.locator(".ytn-card-item").first()).toContainText("AI");

    await popup.reload();
    await expect(popup.locator("#statCards")).toHaveText("2");
    await expect(popup.locator("#consentStatus")).toContainText("You agreed to send notes to Gemini");
    await popup.locator("#aiSettings summary").click(); // settings fold away once a key is saved
    await popup.locator("#withdrawConsent").click();
    await expect(popup.locator("#consentStatus")).toContainText("Not agreed yet");
    await popup.close();
    await page.close();
});

test("popup opens the demo in its own tab, separate from real data", async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const [demo] = await Promise.all([context.waitForEvent("page"), popup.locator("#openDemo").click()]);
    await expect(demo.locator("#yt-notes-box .ytn-banner-demo")).toBeVisible();
    await expect(demo.locator("#ytn-due-badge")).toHaveText("2 due here · 3 total");
    const realNotes = await popup.evaluate(() => chrome.storage.local.get("notes").then(r => (r.notes || []).length));
    expect(realNotes).toBe(2); // the demo's sample notes never reach the extension's storage
    await demo.close();
    await popup.close();
});
