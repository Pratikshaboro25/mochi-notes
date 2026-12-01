// Popup: progress overview + Gemini/OpenAI provider and key settings.
// API keys are stored in chrome.storage.local and used only by background.js.

async function loadStats() {
    const { notes = [], flashcards = [] } =
        await chrome.storage.local.get(["notes", "flashcards"]);
    const now = Date.now();

    const due = flashcards.filter(c => (c.nextReview || 0) <= now).length;
    document.getElementById("statDue").textContent = due;
    document.getElementById("statDueLabel").textContent = due === 1 ? "flashcard due today" : "flashcards due today";
    document.getElementById("statNotes").textContent = notes.length;
    document.getElementById("statVideos").textContent =
        new Set(notes.map(n => n.videoId)).size;
    document.getElementById("statCards").textContent = flashcards.length;
    document.getElementById("statMastered").textContent =
        flashcards.filter(c => (c.box || 1) >= 5).length;
    document.getElementById("statAi").textContent =
        flashcards.filter(c => c.source === "ai").length;
    document.getElementById("statReviewed").textContent =
        flashcards.filter(c => c.lastReviewed).length;
}

const PET_STAGE_NAMES = [
    [0, "tiny sprout"],
    [20, "little sprout"],
    [60, "leafy"],
    [150, "budding"],
    [300, "full bloom"]
];

async function loadPet() {
    const { pet } = await chrome.storage.local.get("pet");
    if (!pet || !pet.xp) return;

    const stage = PET_STAGE_NAMES.filter(([min]) => pet.xp >= min).pop()[1];
    const today = new Date();
    const yesterday = new Date(Date.now() - 864e5);
    const dayKey = date =>
        `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    const streak =
        (pet.lastStudyDay === dayKey(today) ||
         pet.lastStudyDay === dayKey(yesterday)) ? pet.streak : 0;

    document.getElementById("petLine").textContent =
        `✿ Mochi is ${stage} · ${pet.xp} xp` +
        (streak > 0 ? ` · ☀ ${streak}-day streak` : "");
}

function setStatus(id, message, type = "") {
    const element = document.getElementById(id);
    element.textContent = message;
    element.className = `status ${type}`.trim();
}

async function loadSettings() {
    const settings = await chrome.storage.local.get([
        "geminiApiKey",
        "openaiApiKey",
        "providerMode",
        "geminiModel",
        "openaiModel"
    ]);

    document.getElementById("providerMode").value =
        settings.providerMode || "auto-gemini";
    document.getElementById("geminiModel").value =
        settings.geminiModel || "auto";
    document.getElementById("openaiModel").value =
        settings.openaiModel || "gpt-4.1-mini";

    // Open the settings automatically when no key is saved yet, so first-time users find them.
    if (!settings.geminiApiKey && !settings.openaiApiKey) {
        document.getElementById("aiSettings").open = true;
    }

    setStatus(
        "geminiKeyStatus",
        settings.geminiApiKey ? "✓ Gemini key saved in this browser" : "No Gemini key saved",
        settings.geminiApiKey ? "ok" : ""
    );
    setStatus(
        "openaiKeyStatus",
        settings.openaiApiKey ? "✓ OpenAI key saved in this browser" : "No OpenAI key saved",
        settings.openaiApiKey ? "ok" : ""
    );
}

async function saveApiKey(inputId, storageKey, statusId, providerName) {
    const input = document.getElementById(inputId);
    const key = input.value.trim();

    if (!key) {
        setStatus(statusId, `Paste an ${providerName} API key first.`, "error");
        return;
    }

    await chrome.storage.local.set({ [storageKey]: key });
    input.value = "";
    setStatus(statusId, `✓ ${providerName} key saved in this browser`, "ok");
    setStatus("settingsStatus", "API key saved.", "ok");
}

document.getElementById("saveGeminiKey").addEventListener("click", () => {
    saveApiKey("geminiApiKey", "geminiApiKey", "geminiKeyStatus", "Gemini");
});

document.getElementById("saveOpenAIKey").addEventListener("click", () => {
    saveApiKey("openaiApiKey", "openaiApiKey", "openaiKeyStatus", "OpenAI");
});

async function saveProviderSettings() {
    const providerMode = document.getElementById("providerMode").value;
    const geminiModel = document.getElementById("geminiModel").value;
    const openaiModel = document.getElementById("openaiModel").value;

    await chrome.storage.local.set({
        providerMode,
        geminiModel,
        openaiModel
    });

    setStatus("settingsStatus", "✓ AI provider and model preferences saved.", "ok");
}

["providerMode", "geminiModel", "openaiModel"].forEach(id => {
    document.getElementById(id).addEventListener("change", saveProviderSettings);
});

loadStats().catch(error => console.error("Could not load stats:", error));
loadPet().catch(error => console.error("Could not load Mochi status:", error));
loadSettings().catch(error => console.error("Could not load AI settings:", error));
