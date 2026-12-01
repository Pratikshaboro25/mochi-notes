// Popup: progress overview across all videos + API key settings.
// (Manifest V3 doesn't allow inline <script> in extension pages, so this lives in its own file.)

async function loadStats(){
    const { notes = [], flashcards = [] } = await chrome.storage.local.get(["notes", "flashcards"]);
    const now = Date.now();

    document.getElementById("statDue").textContent = flashcards.filter(c => (c.nextReview || 0) <= now).length;
    document.getElementById("statNotes").textContent = notes.length;
    document.getElementById("statVideos").textContent = new Set(notes.map(n => n.videoId)).size;
    document.getElementById("statCards").textContent = flashcards.length;
    document.getElementById("statMastered").textContent = flashcards.filter(c => (c.box || 1) >= 5).length;
    document.getElementById("statAi").textContent = flashcards.filter(c => c.source === "ai").length;
    document.getElementById("statReviewed").textContent = flashcards.filter(c => c.lastReviewed).length;
}

const PET_STAGE_NAMES = [[0, "tiny sprout"], [20, "little sprout"], [60, "leafy"], [150, "budding"], [300, "full bloom"]];

async function loadPet(){
    const { pet } = await chrome.storage.local.get("pet");
    if (!pet || !pet.xp) return;
    const stage = PET_STAGE_NAMES.filter(([min]) => pet.xp >= min).pop()[1];
    const d = new Date();
    const y = new Date(Date.now() - 864e5);
    const key = x => `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
    const streak = (pet.lastStudyDay === key(d) || pet.lastStudyDay === key(y)) ? pet.streak : 0;
    document.getElementById("petLine").textContent =
        `✿ Mochi is ${stage} · ${pet.xp} xp` + (streak > 0 ? ` · ☀ ${streak}-day streak` : "");
}

async function loadKeyStatus(){
    const { geminiApiKey } = await chrome.storage.local.get("geminiApiKey");
    const status = document.getElementById("keyStatus");
    status.textContent = geminiApiKey ? "✓ Key saved" : "No key saved yet";
    status.className = geminiApiKey ? "ok" : "";
}

document.getElementById("saveKey").addEventListener("click", async () => {
    const input = document.getElementById("apiKey");
    const key = input.value.trim();
    if (key === "") {
        document.getElementById("keyStatus").textContent = "Paste a key first.";
        return;
    }
    await chrome.storage.local.set({ geminiApiKey: key });
    input.value = "";
    loadKeyStatus();
});

loadStats();
loadPet();
loadKeyStatus();
