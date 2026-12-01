// Popup: progress overview across all videos + API key settings.
// (Manifest V3 doesn't allow inline <script> in extension pages, so this lives in its own file.)

async function loadStats(){
    const { notes = [], flashcards = [] } = await chrome.storage.local.get(["notes", "flashcards"]);
    const now = Date.now();

    document.getElementById("statNotes").textContent = notes.length;
    document.getElementById("statVideos").textContent = new Set(notes.map(n => n.videoId)).size;
    document.getElementById("statCards").textContent = flashcards.length;
    document.getElementById("statDue").textContent = flashcards.filter(c => (c.nextReview || 0) <= now).length;
    document.getElementById("statMastered").textContent = flashcards.filter(c => (c.box || 1) >= 5).length;
    document.getElementById("statAi").textContent = flashcards.filter(c => c.source === "ai").length;
}

async function loadKeyStatus(){
    const { geminiApiKey } = await chrome.storage.local.get("geminiApiKey");
    document.getElementById("keyStatus").textContent = geminiApiKey ? "Key saved ✓" : "No key saved yet";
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
loadKeyStatus();
