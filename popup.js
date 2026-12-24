// Popup: progress overview, demo link, AI provider/key settings and consent.
// API keys are kept in chrome.storage.local and used only by background.js.
const SRS = window.MochiSRS;
const Game = window.MochiGame;
const CONSENT_VERSION = 1;
const NAMES = { gemini: "Gemini", openai: "OpenAI" };

const $ = id => document.getElementById(id);

async function loadStats() {
    const { notes = [], flashcards = [], reviewLog = [] } = await chrome.storage.local.get(["notes", "flashcards", "reviewLog"]);
    const s = SRS.summarise(flashcards, reviewLog, Date.now());
    $("statDue").textContent = s.dueIncludingNew;
    $("statDueLabel").textContent = s.dueIncludingNew === 1 ? "flashcard due today" : "flashcards due today";
    $("statNotes").textContent = notes.length;
    $("statVideos").textContent = new Set(notes.map(n => n.videoId)).size;
    $("statCards").textContent = flashcards.length;
    $("statStruggling").textContent = s.struggling;
    $("statMastered").textContent = s.mastered;
    $("statRecall").textContent = s.recall30d === null ? "–" : `${Math.round(s.recall30d * 100)}%`;
}

async function loadPet() {
    const { pet } = await chrome.storage.local.get("pet");
    if (!pet || !pet.xp) return;
    const stage = Game.STAGES[Game.stageIndex(pet.xp)].name;
    const streak = Game.currentStreak(pet, Date.now());
    $("petLine").textContent = `✿ Mochi is ${stage} · ${pet.xp} xp` + (streak > 0 ? ` · ☀ ${streak}-day streak` : "");
}

function setStatus(id, message, type = "") {
    const element = $(id);
    element.textContent = message;
    element.className = `status ${type}`.trim();
}

async function loadSettings() {
    const s = await chrome.storage.local.get(["geminiApiKey", "openaiApiKey", "providerMode", "geminiModel", "openaiModel", "aiConsent"]);
    $("providerMode").value = s.providerMode || "auto-gemini";
    const geminiModel = s.geminiModel || "auto";
    if (![...$("geminiModel").options].some(o => o.value === geminiModel)) $("geminiModel").appendChild(new Option(geminiModel, geminiModel));
    $("geminiModel").value = geminiModel;
    $("openaiModel").value = s.openaiModel || "gpt-4.1-mini";
    if (!s.geminiApiKey && !s.openaiApiKey) $("aiSettings").open = true;
    for (const [p, label] of [["gemini", "Gemini"], ["openai", "OpenAI"]]) {
        const has = Boolean(s[`${p}ApiKey`]);
        setStatus(`${p}KeyStatus`, has ? `✓ ${label} key saved in this browser` : `No ${label} key saved`, has ? "ok" : "");
        $(`remove${label === "Gemini" ? "Gemini" : "OpenAI"}Key`).hidden = !has;
    }
    const consent = s.aiConsent && s.aiConsent.version === CONSENT_VERSION ? s.aiConsent : null;
    const agreed = consent ? Object.keys(consent.providers || {}) : [];
    $("consentStatus").textContent = agreed.length
        ? `You agreed to send notes to ${agreed.map(p => NAMES[p]).join(" and ")}.`
        : "Not agreed yet: Mochi will ask before the first request.";
    $("withdrawConsent").hidden = agreed.length === 0;
}

async function saveApiKey(inputId, storageKey, statusId, providerName) {
    const input = $(inputId);
    const key = input.value.trim();
    if (!key) { setStatus(statusId, `Paste a ${providerName} API key first.`, "error"); return; }
    if (/\s/.test(key) || key.length < 20) { setStatus(statusId, "That doesn't look like an API key. Check you copied all of it.", "error"); return; }
    await chrome.storage.local.set({ [storageKey]: key });
    input.value = "";
    await loadSettings();
    setStatus("settingsStatus", `${providerName} key saved.`, "ok");
}

async function removeKey(storageKey, providerName) {
    await chrome.storage.local.remove(storageKey);
    await loadSettings();
    setStatus("settingsStatus", `${providerName} key removed.`, "ok");
}

$("saveGeminiKey").addEventListener("click", () => saveApiKey("geminiApiKey", "geminiApiKey", "geminiKeyStatus", "Gemini"));
$("saveOpenAIKey").addEventListener("click", () => saveApiKey("openaiApiKey", "openaiApiKey", "openaiKeyStatus", "OpenAI"));
$("removeGeminiKey").addEventListener("click", () => removeKey("geminiApiKey", "Gemini"));
$("removeOpenAIKey").addEventListener("click", () => removeKey("openaiApiKey", "OpenAI"));
$("withdrawConsent").addEventListener("click", async () => {
    await chrome.storage.local.remove("aiConsent");
    await loadSettings();
    setStatus("settingsStatus", "Consent withdrawn. Mochi will ask again before sending anything.", "ok");
});
["providerMode", "geminiModel", "openaiModel"].forEach(id => $(id).addEventListener("change", async () => {
    await chrome.storage.local.set({ providerMode: $("providerMode").value, geminiModel: $("geminiModel").value, openaiModel: $("openaiModel").value });
    setStatus("settingsStatus", "✓ Provider and model preferences saved.", "ok");
}));
$("openDemo").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("demo/index.html") }));

loadStats().catch(e => console.error("Could not load stats:", e));
loadPet().catch(e => console.error("Could not load Mochi:", e));
loadSettings().catch(e => console.error("Could not load settings:", e));
