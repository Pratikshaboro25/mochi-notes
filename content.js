// Mochi Notes: content script
// Runs on YouTube. Captures timestamped notes, manages flashcards with spaced
// repetition, and builds all of the on-page interface.

// ---------- Styles ----------
// All styles live in one stylesheet with "ytn-" prefixed class names, so they
// don't clash with YouTube's own CSS. Sizes are in px because YouTube sets the
// root font size to 10px, which would shrink anything sized in rem.
const STYLES = `
.ytn-root, .ytn-root * { box-sizing: border-box; }
.ytn-root {
    --ytn-paper: #fbf8f3; --ytn-paper-2: #f4efe7; --ytn-ink: #4a4453; --ytn-muted: #948c9e; --ytn-line: #e8e1d7;
    --ytn-lavender: #9d8ccf; --ytn-lavender-soft: #ece7f7;
    --ytn-sage: #7fa877; --ytn-sage-soft: #e2eedd;
    --ytn-peach: #e0896a; --ytn-peach-soft: #fbe4da;
    --ytn-sky: #6b9cc4; --ytn-sky-soft: #e1edf7;
    --ytn-soft-shadow: 0 6px 18px rgba(74,68,83,0.10);
    --ytn-serif: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
    font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif; font-size: 13px; line-height: 1.5; color: var(--ytn-ink);
}
.ytn-panel {
    position: fixed; top: 68px; right: 16px; z-index: 2000; width: 320px;
    max-height: calc(100vh - 84px); display: flex; flex-direction: column;
    background-color: var(--ytn-paper);
    background-image: radial-gradient(var(--ytn-line) 1px, transparent 1px); background-size: 16px 16px;
    border: 1px solid var(--ytn-line); border-radius: 22px;
    box-shadow: 0 18px 40px rgba(30,24,40,0.28); overflow: hidden;
}
.ytn-header { display: flex; align-items: center; gap: 8px; padding: 14px 16px 12px; background: linear-gradient(135deg, var(--ytn-lavender-soft), var(--ytn-peach-soft)); }
.ytn-title { font-family: var(--ytn-serif); font-size: 17px; font-style: italic; flex: 1; color: #5a4f6e; }
.ytn-badge { font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,0.75); color: #6d5ca8; }
.ytn-badge[hidden] { display: none; }
.ytn-icon-btn { background: rgba(255,255,255,0.6); border: none; color: var(--ytn-muted); cursor: pointer; width: 28px; height: 28px; border-radius: 50%; font-size: 16px; line-height: 1; padding: 0; transition: background 0.2s, color 0.2s; }
.ytn-icon-btn:hover { background: #fff; color: var(--ytn-ink); }
.ytn-body { display: flex; flex-direction: column; gap: 14px; padding: 14px 16px 16px; overflow-y: auto; }
.ytn-panel.ytn-collapsed .ytn-body, .ytn-panel.ytn-collapsed .ytn-panel-foot { display: none; }
.ytn-body { flex: 1 1 auto; min-height: 0; }
.ytn-panel-foot { flex-shrink: 0; padding: 12px 16px 14px; border-top: 1px solid var(--ytn-line); background: var(--ytn-paper); }
.ytn-label { font-family: var(--ytn-serif); font-style: italic; font-size: 13px; color: var(--ytn-muted); margin-bottom: 6px; }
.ytn-textarea, .ytn-input, .ytn-select {
    width: 100%; background: #fff; color: var(--ytn-ink); border: 1px solid var(--ytn-line);
    border-radius: 14px; padding: 9px 12px; font: inherit; outline: none; transition: border-color 0.2s, box-shadow 0.2s;
}
.ytn-textarea { min-height: 72px; resize: vertical; line-height: 24px; padding-top: 6px;
    background-image: repeating-linear-gradient(transparent 0 23px, #f1ebe2 23px 24px); background-attachment: local; }
.ytn-textarea:focus, .ytn-input:focus, .ytn-select:focus { border-color: #c9bde8; box-shadow: 0 0 0 4px rgba(157,140,207,0.15); }
.ytn-textarea::placeholder, .ytn-input::placeholder { color: #b5adbd; font-style: italic; }
.ytn-row { display: flex; gap: 8px; align-items: center; }
.ytn-select { width: auto; flex: 1; padding: 8px 10px; }
.ytn-btn {
    border: 1px solid var(--ytn-line); background: #fff; color: var(--ytn-ink);
    border-radius: 999px; padding: 8px 14px; font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap;
    box-shadow: var(--ytn-soft-shadow); transition: transform 0.2s, box-shadow 0.2s, background 0.2s;
}
.ytn-btn:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(74,68,83,0.14); }
.ytn-btn:active { transform: translateY(0); }
.ytn-btn:focus, .ytn-icon-btn:focus, .ytn-time:focus, .ytn-mini:focus { outline: none; }
.ytn-btn:focus-visible, .ytn-icon-btn:focus-visible, .ytn-time:focus-visible, .ytn-mini:focus-visible { box-shadow: 0 0 0 3px rgba(157,140,207,0.45); }
.ytn-btn:disabled { opacity: 0.45; cursor: default; transform: none; }
.ytn-btn-primary { background: linear-gradient(135deg, #b4a5e2, #9a88cc); border-color: transparent; color: #fff; }
.ytn-btn-ghost { background: none; border-color: transparent; box-shadow: none; color: var(--ytn-muted); }
.ytn-btn-ghost:hover { background: var(--ytn-paper-2); color: var(--ytn-ink); box-shadow: none; transform: none; }
.ytn-hint { font-size: 11px; color: var(--ytn-muted); }
.ytn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ytn-list { display: flex; flex-direction: column; gap: 6px; max-height: 190px; overflow-y: auto; padding: 2px; }
.ytn-empty { padding: 18px 12px; text-align: center; color: var(--ytn-muted); font-family: var(--ytn-serif); font-style: italic; background: #fff; border: 1px dashed var(--ytn-line); border-radius: 16px; }
.ytn-note { position: relative; display: flex; gap: 10px; padding: 10px 12px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 16px; align-items: flex-start; transition: box-shadow 0.2s; }
.ytn-note:hover { box-shadow: var(--ytn-soft-shadow); }
.ytn-time { flex-shrink: 0; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: var(--ytn-lavender-soft); color: #6d5ca8; border: none; cursor: pointer; transition: background 0.2s; font-variant-numeric: tabular-nums; }
.ytn-time:hover { background: #ddd4f2; }
.ytn-note-main { flex: 1; min-width: 0; word-wrap: break-word; }
.ytn-tag { display: inline-block; margin-top: 5px; font-size: 10.5px; font-weight: 600; padding: 1px 9px; border-radius: 999px; text-transform: lowercase; }
.ytn-tag::before { margin-right: 3px; }
.ytn-tag-important { background: var(--ytn-peach-soft); color: #b5603f; }
.ytn-tag-important::before { content: "✦"; }
.ytn-tag-revision { background: var(--ytn-sage-soft); color: #4f7a47; }
.ytn-tag-revision::before { content: "↻"; }
.ytn-tag-doubt { background: var(--ytn-sky-soft); color: #3f6f97; }
.ytn-tag-doubt::before { content: "?"; }
.ytn-note-actions { position: absolute; top: 7px; right: 8px; display: flex; gap: 2px; padding: 2px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 999px; box-shadow: var(--ytn-soft-shadow); opacity: 0; pointer-events: none; transition: opacity 0.2s; }
.ytn-note:hover .ytn-note-actions { opacity: 1; pointer-events: auto; }
.ytn-mini { background: none; border: none; color: var(--ytn-muted); cursor: pointer; font: inherit; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.ytn-mini:hover { background: var(--ytn-paper-2); color: var(--ytn-ink); }
.ytn-mini-done { color: var(--ytn-sage); }
.ytn-overlay { position: fixed; inset: 0; z-index: 2100; background: rgba(60,52,72,0.35); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; animation: ytn-fade 0.25s ease; }
.ytn-modal { width: 440px; max-width: calc(100vw - 32px); max-height: 80vh; display: flex; flex-direction: column; background-color: var(--ytn-paper); background-image: radial-gradient(var(--ytn-line) 1px, transparent 1px); background-size: 16px 16px; border-radius: 26px; box-shadow: 0 24px 60px rgba(30,24,40,0.3); overflow: hidden; animation: ytn-rise 0.3s ease; }
.ytn-modal-head { display: flex; align-items: center; padding: 16px 20px 14px; background: linear-gradient(135deg, var(--ytn-lavender-soft), var(--ytn-peach-soft)); }
.ytn-modal-title { flex: 1; font-family: var(--ytn-serif); font-style: italic; font-size: 19px; color: #5a4f6e; }
.ytn-modal-body { padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.ytn-modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 20px 18px; }
.ytn-progress { height: 8px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 999px; overflow: hidden; }
.ytn-progress > div { height: 100%; background: linear-gradient(90deg, #bcd8b4, #8fb986); border-radius: 999px; transition: width 0.35s ease; }
.ytn-meta { display: flex; justify-content: space-between; font-size: 12px; color: var(--ytn-muted); }
.ytn-card { min-height: 170px; display: flex; flex-direction: column; justify-content: center; gap: 10px; padding: 24px; text-align: center; border-radius: 22px; cursor: pointer;
    background: #fff repeating-linear-gradient(transparent 0 27px, #f3eee6 27px 28px); border: 1px solid var(--ytn-line); box-shadow: var(--ytn-soft-shadow); transition: transform 0.2s; }
.ytn-card:hover { transform: translateY(-2px); }
.ytn-flip { animation: ytn-flip 0.35s ease; }
.ytn-card-side { font-family: var(--ytn-serif); font-style: italic; font-size: 13px; color: var(--ytn-muted); }
.ytn-card-text { font-size: 17px; font-weight: 500; color: var(--ytn-ink); }
.ytn-btn-again { background: var(--ytn-peach-soft); color: #b5603f; border-color: transparent; }
.ytn-btn-good { background: var(--ytn-sage-soft); color: #4f7a47; border-color: transparent; }
.ytn-suggestion { display: flex; gap: 12px; padding: 14px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 18px; cursor: pointer; transition: box-shadow 0.2s, border-color 0.2s; }
.ytn-suggestion:hover { box-shadow: var(--ytn-soft-shadow); }
.ytn-suggestion:has(input:checked) { border-color: #cfc4ec; }
.ytn-suggestion input { margin-top: 3px; width: 16px; height: 16px; accent-color: #9a88cc; }
.ytn-q { font-weight: 600; margin-bottom: 4px; }
.ytn-a { color: #6f6779; }
.ytn-video-row { padding: 14px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 18px; cursor: pointer; transition: box-shadow 0.2s; }
.ytn-video-row:hover { box-shadow: var(--ytn-soft-shadow); }
.ytn-video-title { font-weight: 600; margin-bottom: 2px; }
.ytn-status { font-size: 13px; color: var(--ytn-muted); font-style: italic; }
.ytn-status-error { color: #c0584a; font-style: normal; }
.ytn-spinner { width: 18px; height: 18px; border: 2px solid var(--ytn-lavender-soft); border-top-color: var(--ytn-lavender); border-radius: 50%; animation: ytn-spin 0.9s linear infinite; }
@keyframes ytn-spin { to { transform: rotate(360deg); } }
@keyframes ytn-fade { from { opacity: 0; } }
@keyframes ytn-rise { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
@keyframes ytn-flip { 0% { transform: rotateX(0); } 50% { transform: rotateX(90deg); opacity: 0.4; } 100% { transform: rotateX(0); } }
.ytn-toast { position: fixed; left: 50%; bottom: 32px; transform: translateX(-50%); z-index: 2200; background: #fff; color: #4a4453; border: 1px solid #e8e1d7; padding: 10px 18px; border-radius: 999px; font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif; font-size: 13px; box-shadow: 0 10px 28px rgba(30,24,40,0.25); animation: ytn-rise 0.3s ease; }
.ytn-pet { display: flex; gap: 10px; align-items: center; padding: 10px 12px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 20px; }
.ytn-pet-art { flex-shrink: 0; width: 60px; height: 60px; cursor: pointer; animation: ytn-bob 3.2s ease-in-out infinite; }
.ytn-pet-art.ytn-hop { animation: ytn-hop 0.5s ease; }
.ytn-pet-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.ytn-pet-name { display: flex; align-items: baseline; gap: 6px; }
.ytn-pet-name b { font-family: var(--ytn-serif); font-style: italic; font-weight: normal; font-size: 16px; color: #5a4f6e; }
.ytn-pet-stage { font-size: 11px; color: var(--ytn-muted); }
.ytn-bubble { position: relative; font-size: 12px; line-height: 1.4; padding: 6px 10px; background: var(--ytn-lavender-soft); color: #5a4f6e; border-radius: 12px; }
.ytn-xp { height: 6px; background: var(--ytn-paper-2); border-radius: 999px; overflow: hidden; }
.ytn-xp > div { height: 100%; background: linear-gradient(90deg, #f6c6b3, #e0896a); border-radius: 999px; transition: width 0.4s ease; }
.ytn-pet-meta { display: flex; justify-content: space-between; gap: 6px; font-size: 11px; color: var(--ytn-muted); white-space: nowrap; }
@keyframes ytn-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes ytn-hop { 0% { transform: translateY(0) scale(1); } 35% { transform: translateY(-10px) scale(1.05, 0.95); } 70% { transform: translateY(0) scale(0.97, 1.03); } 100% { transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .ytn-root *, .ytn-toast { animation: none !important; transition: none !important; } }
`;

function injectStyles(){
    if (document.getElementById("ytn-styles")) return;
    const style = document.createElement("style");
    style.id = "ytn-styles";
    style.textContent = STYLES;
    document.head.appendChild(style);
}

// Small helper to create an element with a class and text in one line.
function el(tag, className, text){
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// A short message at the bottom of the screen, used instead of alert().
function showToast(message){
    document.querySelectorAll(".ytn-toast").forEach(t => t.remove());
    const toast = el("div", "ytn-toast", message);
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
}

// Shared modal: title bar, scrollable body, optional footer.
// Closes on the × button, on Escape, or on a click outside the modal.
function createModal(title){
    const overlay = el("div", "ytn-root ytn-overlay");
    const modal = el("div", "ytn-modal");
    const head = el("div", "ytn-modal-head");
    const closeBtn = el("button", "ytn-icon-btn", "×");
    closeBtn.title = "Close (Esc)";
    head.appendChild(el("div", "ytn-modal-title", title));
    head.appendChild(closeBtn);
    const body = el("div", "ytn-modal-body");
    const foot = el("div", "ytn-modal-foot");
    modal.appendChild(head);
    modal.appendChild(body);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const closeHandlers = [];
    function close(){
        window.removeEventListener("keydown", onKey, true);
        overlay.remove();
        closeHandlers.forEach(fn => fn());
    }
    function onKey(e){
        if (e.key === "Escape") { e.stopPropagation(); close(); }
    }
    window.addEventListener("keydown", onKey, true);
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("click", e => { if (e.target === overlay) close(); });

    return {
        body,
        close,
        onClose: fn => closeHandlers.push(fn),
        addFooter(){ modal.appendChild(foot); return foot; }
    };
}

// ---------- Video helpers ----------
let sortMode = "timestamp";

function getVideoId(){
    const params = new URLSearchParams(location.search);
    return params.get("v");
}

function getVideoTitle(){
    const raw = document.title || "Untitled video";
    return raw.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "");
}

function formatTime(totalSeconds){
    const s = Math.floor(totalSeconds);
    const minutes = Math.floor(s / 60);
    const seconds = s % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function seekTo(seconds){
    const video = document.querySelector("video");
    if (video) {
        video.currentTime = seconds;
    }
}

function openVideoAt(videoId, seconds){
    window.open(`https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`, "_blank");
}

// ---------- Spaced repetition (Leitner boxes) ----------
// Every flashcard sits in a box from 1 to 5. Knowing a card moves it up one box,
// missing it sends it back to box 1. Higher boxes wait longer before coming back.
const DAY_MS = 24 * 60 * 60 * 1000;
const BOX_INTERVAL_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };

function isDue(card){
    return (card.nextReview || 0) <= Date.now(); // cards from before v2 have no date, so they count as due
}

function scheduleCard(card, known){
    const currentBox = card.box || 1;
    const box = known ? Math.min(currentBox + 1, 5) : 1;
    return {
        ...card,
        status: known ? "known" : "unknown",
        box: box,
        lastReviewed: Date.now(),
        nextReview: Date.now() + BOX_INTERVAL_DAYS[box] * DAY_MS
    };
}

// ---------- Study pet (Mochi) ----------
// A small habit loop: studying earns XP, XP grows the sprout on Mochi's head,
// a daily streak rewards coming back, and Mochi's mood reflects whether
// flashcards are piling up. Stored as one object: { xp, streak, lastStudyDay }.
const PET_NAME = "Mochi";
const PET_STAGES = [
    { minXp: 0,   name: "tiny sprout" },
    { minXp: 20,  name: "little sprout" },
    { minXp: 60,  name: "leafy" },
    { minXp: 150, name: "budding" },
    { minXp: 300, name: "full bloom" }
];
const XP = { note: 2, review: 1, knownBonus: 1 };
let lastDueCount = 0;

function dayKey(date){
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function stageIndex(xp){
    let index = 0;
    PET_STAGES.forEach((stage, i) => { if (xp >= stage.minXp) index = i; });
    return index;
}

async function getPet(){
    const { pet } = await chrome.storage.local.get("pet");
    return pet || { xp: 0, streak: 0, lastStudyDay: null };
}

// A streak only counts if the last study day was today or yesterday.
function currentStreak(pet){
    const today = dayKey(new Date());
    const yesterday = dayKey(new Date(Date.now() - DAY_MS));
    return (pet.lastStudyDay === today || pet.lastStudyDay === yesterday) ? pet.streak : 0;
}

function petMood(pet){
    if (pet.lastStudyDay === dayKey(new Date())) return "happy";
    if (lastDueCount > 0) return "sleepy";
    return "calm";
}

function petMessage(pet, mood){
    if (pet.xp === 0) return `Hi! I'm ${PET_NAME}. I grow a little every time you study ✿`;
    const lines = {
        happy: ["You studied today. I'm so proud of you ✿", "My leaves feel bigger already", "Another little note for our garden"],
        sleepy: [`${lastDueCount} card${lastDueCount === 1 ? " is" : "s are"} waiting… shall we? ☾`, "I get sleepy when cards pile up", "Just one quick review? For me?"],
        calm: ["Pause at a moment worth remembering", "Ready when you are ✧", "Notes help me grow"]
    };
    const options = lines[mood];
    return options[Math.floor(Math.random() * options.length)];
}

// Mochi is drawn as inline SVG. Only fixed shapes go into this string (no user text),
// so building it with innerHTML is safe. The sprout grows with the stage, the eyes follow the mood.
function petSvg(stage, mood){
    const sprouts = [
        `<path d="M50 30 Q50 22 50 18" stroke="#7fa877" stroke-width="3" fill="none" stroke-linecap="round"/>`,
        `<path d="M50 30 Q50 20 50 14" stroke="#7fa877" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="57" cy="15" rx="7" ry="4" fill="#a8c99f" transform="rotate(-25 57 15)"/>`,
        `<path d="M50 30 Q50 18 50 11" stroke="#7fa877" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="58" cy="13" rx="8" ry="4.5" fill="#a8c99f" transform="rotate(-25 58 13)"/><ellipse cx="42" cy="16" rx="8" ry="4.5" fill="#94bd8b" transform="rotate(25 42 16)"/>`,
        `<path d="M50 30 Q50 16 50 8" stroke="#7fa877" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="58" cy="14" rx="8" ry="4.5" fill="#a8c99f" transform="rotate(-25 58 14)"/><ellipse cx="42" cy="17" rx="8" ry="4.5" fill="#94bd8b" transform="rotate(25 42 17)"/><circle cx="50" cy="7" r="4.5" fill="#f6c6b3"/>`,
        `<path d="M50 30 Q50 16 50 9" stroke="#7fa877" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="58" cy="15" rx="8" ry="4.5" fill="#a8c99f" transform="rotate(-25 58 15)"/><ellipse cx="42" cy="18" rx="8" ry="4.5" fill="#94bd8b" transform="rotate(25 42 18)"/><g fill="#f4a9c0"><circle cx="50" cy="3" r="3.5"/><circle cx="55" cy="7" r="3.5"/><circle cx="45" cy="7" r="3.5"/><circle cx="52" cy="11" r="3.5"/><circle cx="48" cy="11" r="3.5"/></g><circle cx="50" cy="7.5" r="2.5" fill="#ffe08a"/>`
    ];
    const eyes = {
        happy: `<path d="M38 56 Q41 52 44 56" stroke="#4a4453" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M56 56 Q59 52 62 56" stroke="#4a4453" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
        sleepy: `<path d="M37 56 L45 56" stroke="#4a4453" stroke-width="2.4" stroke-linecap="round"/><path d="M55 56 L63 56" stroke="#4a4453" stroke-width="2.4" stroke-linecap="round"/><text x="72" y="36" font-size="11" fill="#9d8ccf" font-family="Georgia, serif" font-style="italic">z</text><text x="79" y="28" font-size="8" fill="#9d8ccf" font-family="Georgia, serif" font-style="italic">z</text>`,
        calm: `<circle cx="41" cy="55" r="2.8" fill="#4a4453"/><circle cx="59" cy="55" r="2.8" fill="#4a4453"/><circle cx="42" cy="54" r="0.9" fill="#fff"/><circle cx="60" cy="54" r="0.9" fill="#fff"/>`
    };
    const mouth = mood === "sleepy"
        ? `<ellipse cx="50" cy="64" rx="2.2" ry="1.6" fill="#4a4453"/>`
        : `<path d="M46 62 Q50 66 54 62" stroke="#4a4453" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    return `<svg viewBox="0 0 100 100" width="60" height="60" aria-hidden="true">
        <ellipse cx="50" cy="90" rx="26" ry="4" fill="#4a4453" opacity="0.08"/>
        ${sprouts[stage]}
        <path d="M20 62 C20 40 34 29 50 29 C66 29 80 40 80 62 C80 79 68 87 50 87 C32 87 20 79 20 62 Z" fill="#f3eefc" stroke="#4a4453" stroke-width="2.2"/>
        <path d="M30 80 Q32 86 37 86" stroke="#4a4453" stroke-width="2" fill="none" stroke-linecap="round"/>
        <path d="M70 80 Q68 86 63 86" stroke="#4a4453" stroke-width="2" fill="none" stroke-linecap="round"/>
        <ellipse cx="33" cy="63" rx="5" ry="3" fill="#f6c6b3" opacity="0.8"/>
        <ellipse cx="67" cy="63" rx="5" ry="3" fill="#f6c6b3" opacity="0.8"/>
        ${eyes[mood]}
        ${mouth}
    </svg>`;
}

function createPetCard(){
    const card = el("div", "ytn-pet");
    const art = el("div", "ytn-pet-art");
    art.id = "ytn-pet-art";
    art.title = `Say hi to ${PET_NAME}`;
    const info = el("div", "ytn-pet-info");
    const nameRow = el("div", "ytn-pet-name");
    nameRow.appendChild(el("b", null, PET_NAME));
    const stage = el("span", "ytn-pet-stage");
    stage.id = "ytn-pet-stage";
    nameRow.appendChild(stage);
    const bubble = el("div", "ytn-bubble");
    bubble.id = "ytn-pet-bubble";
    const xpBar = el("div", "ytn-xp");
    const xpFill = el("div");
    xpFill.id = "ytn-pet-xp";
    xpBar.appendChild(xpFill);
    const meta = el("div", "ytn-pet-meta");
    const xpText = el("span");
    xpText.id = "ytn-pet-xp-text";
    const streakText = el("span");
    streakText.id = "ytn-pet-streak";
    meta.appendChild(xpText);
    meta.appendChild(streakText);
    info.appendChild(nameRow);
    info.appendChild(bubble);
    info.appendChild(xpBar);
    info.appendChild(meta);
    card.appendChild(art);
    card.appendChild(info);

    // Clicking Mochi makes it hop and say something new.
    art.addEventListener("click", async () => {
        renderPet(await getPet(), { hop: true });
    });
    return card;
}

function hop(art){
    art.classList.remove("ytn-hop");
    void art.offsetWidth; // restarts the CSS animation
    art.classList.add("ytn-hop");
}

async function renderPet(pet, options = {}){
    if (!pet) pet = await getPet();
    const art = document.getElementById("ytn-pet-art");
    if (!art) return;
    const index = stageIndex(pet.xp);
    const mood = petMood(pet);
    art.innerHTML = petSvg(index, mood);
    document.getElementById("ytn-pet-stage").textContent = `· ${PET_STAGES[index].name}`;
    document.getElementById("ytn-pet-bubble").textContent = options.message || petMessage(pet, mood);

    const next = PET_STAGES[index + 1];
    const fill = document.getElementById("ytn-pet-xp");
    const xpText = document.getElementById("ytn-pet-xp-text");
    if (next) {
        const progress = (pet.xp - PET_STAGES[index].minXp) / (next.minXp - PET_STAGES[index].minXp);
        fill.style.width = `${Math.round(progress * 100)}%`;
        xpText.textContent = `${pet.xp} / ${next.minXp} xp`;
    } else {
        fill.style.width = "100%";
        xpText.textContent = `${pet.xp} xp · grown`;
    }
    const streak = currentStreak(pet);
    document.getElementById("ytn-pet-streak").textContent = streak > 0 ? `☀ ${streak} day${streak === 1 ? "" : "s"}` : "no streak yet";

    if (options.hop) hop(art);
}

// Called whenever the student does something that counts as studying.
async function awardXp(amount){
    const pet = await getPet();
    const stageBefore = stageIndex(pet.xp);
    const today = dayKey(new Date());
    const yesterday = dayKey(new Date(Date.now() - DAY_MS));

    if (pet.lastStudyDay !== today) {
        pet.streak = pet.lastStudyDay === yesterday ? pet.streak + 1 : 1;
        pet.lastStudyDay = today;
    }
    pet.xp += amount;
    await chrome.storage.local.set({ pet });

    const stageAfter = stageIndex(pet.xp);
    if (stageAfter > stageBefore) {
        renderPet(pet, { hop: true, message: `I grew! I'm ${PET_STAGES[stageAfter].name} now ✿` });
        showToast(`${PET_NAME} grew into ${PET_STAGES[stageAfter].name}! ✿`);
    } else {
        renderPet(pet, { hop: true });
    }
}

// ---------- Notes ----------
async function saveNote(text, tag = "none"){
    const video = document.querySelector("video");
    if (!video || !getVideoId()) {
        showToast("Open a YouTube video to save a note.");
        return false;
    }
    const note = {
        id: crypto.randomUUID(),
        videoId: getVideoId(),
        videoTitle: getVideoTitle(),
        timestamp: formatTime(video.currentTime),
        seconds: Math.floor(video.currentTime),
        text: text,
        tag: tag,
        createdAt: Date.now()
    };

    const result = await chrome.storage.local.get("notes");
    const notes = result.notes || [];
    notes.push(note);
    await chrome.storage.local.set({ notes: notes });
    return true;
}

async function getNotesForCurrentVideo(){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const currentVideoId = getVideoId();
    return allNotes.filter(note => note.videoId === currentVideoId);
}

async function backfillVideoTitle(){
    const currentVideoId = getVideoId();
    const currentTitle = getVideoTitle();
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];

    let changed = false;
    const updated = allNotes.map(n => {
        if (n.videoId === currentVideoId && n.videoTitle !== currentTitle) {
            changed = true;
            return { ...n, videoTitle: currentTitle };
        }
        return n;
    });

    if (changed) {
        await chrome.storage.local.set({ notes: updated });
    }
}

async function deleteNote(noteId){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const updatedNotes = allNotes.filter(note => note.id !== noteId);
    await chrome.storage.local.set({ notes: updatedNotes });
    renderNotes();
}

// Builds "timestamp + text + tag" for a note. Uses textContent everywhere,
// so anything typed into a note is shown as text and never runs as HTML.
function makeNoteMain(note){
    const main = el("div", "ytn-note-main");
    main.appendChild(el("div", null, note.text));
    if (note.tag && note.tag !== "none") {
        main.appendChild(el("span", `ytn-tag ytn-tag-${note.tag}`, note.tag));
    }
    return main;
}

// ---------- Side panel ----------
function createNoteBox(){
    injectStyles();

    const panel = el("div", "ytn-root ytn-panel");
    panel.id = "yt-notes-box";

    // Header: title, due badge, collapse button
    const header = el("div", "ytn-header");
    const title = el("div", "ytn-title", "✿ study notes");
    const dueBadge = el("span", "ytn-badge");
    dueBadge.id = "ytn-due-badge";
    dueBadge.hidden = true;
    const collapseBtn = el("button", "ytn-icon-btn", "–");
    collapseBtn.title = "Collapse";
    header.appendChild(title);
    header.appendChild(dueBadge);
    header.appendChild(collapseBtn);

    function setCollapsed(collapsed){
        panel.classList.toggle("ytn-collapsed", collapsed);
        collapseBtn.textContent = collapsed ? "+" : "–";
        collapseBtn.title = collapsed ? "Expand" : "Collapse";
        chrome.storage.local.set({ panelCollapsed: collapsed });
    }
    collapseBtn.addEventListener("click", () => setCollapsed(!panel.classList.contains("ytn-collapsed")));
    chrome.storage.local.get("panelCollapsed").then(r => {
        if (r.panelCollapsed) setCollapsed(true);
    });

    const body = el("div", "ytn-body");

    // Composer: the note, its tag, and save
    const composer = el("div");
    const timeLabel = el("div", "ytn-label", "a little note");
    const input = el("textarea", "ytn-textarea");
    input.placeholder = "what's worth remembering here?";
    const updateTimeLabel = () => {
        const video = document.querySelector("video");
        timeLabel.textContent = video ? `a little note at ${formatTime(video.currentTime)}` : "a little note";
    };
    input.addEventListener("focus", updateTimeLabel);
    input.addEventListener("input", updateTimeLabel);

    const composerRow = el("div", "ytn-row");
    composerRow.style.marginTop = "8px";
    const tagSelect = el("select", "ytn-select");
    [["none", "No tag"], ["important", "Important"], ["revision", "Revision"], ["doubt", "Doubt"]].forEach(([value, label]) => {
        const opt = el("option", null, label);
        opt.value = value;
        tagSelect.appendChild(opt);
    });
    const saveBtn = el("button", "ytn-btn ytn-btn-primary", "Save note");

    async function handleSave(){
        const text = input.value.trim();
        if (text === "") return;
        const saved = await saveNote(text, tagSelect.value);
        if (saved) {
            input.value = "";
            tagSelect.value = "none";
            updateTimeLabel();
            renderNotes();
            awardXp(XP.note);
        }
    }
    saveBtn.addEventListener("click", handleSave);
    input.addEventListener("keydown", e => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSave();
    });

    composerRow.appendChild(tagSelect);
    composerRow.appendChild(saveBtn);
    composer.appendChild(timeLabel);
    composer.appendChild(input);
    composer.appendChild(composerRow);
    composer.appendChild(Object.assign(el("div", "ytn-hint", "Ctrl/Cmd + Enter to save"), { style: "margin-top:6px" }));

    // Notes list with search and sort
    const notesSection = el("div");
    const notesHead = el("div", "ytn-row");
    notesHead.style.marginBottom = "8px";
    const searchBox = el("input", "ytn-input");
    searchBox.id = "ytn-search";
    searchBox.placeholder = "Search notes";
    searchBox.addEventListener("input", () => renderNotes());
    const sortBtn = el("button", "ytn-btn ytn-btn-ghost", "By time");
    sortBtn.title = "Toggle sort order";
    sortBtn.addEventListener("click", () => {
        sortMode = sortMode === "timestamp" ? "created" : "timestamp";
        sortBtn.textContent = sortMode === "timestamp" ? "By time" : "Newest";
        renderNotes();
    });
    notesHead.appendChild(searchBox);
    notesHead.appendChild(sortBtn);
    const list = el("div", "ytn-list");
    list.id = "yt-notes-list";
    notesSection.appendChild(notesHead);
    notesSection.appendChild(list);

    // Study actions: kept in a footer outside the scrolling area, so they're always visible
    const footer = el("div", "ytn-panel-foot");
    const actions = el("div", "ytn-grid");
    footer.appendChild(actions);
    const aiBtn = el("button", "ytn-btn ytn-btn-primary", "✧ AI flashcards");
    aiBtn.addEventListener("click", openAiGenerator);
    const reviewBtn = el("button", "ytn-btn", "Review cards");
    reviewBtn.id = "yt-review-btn";
    reviewBtn.addEventListener("click", openReviewMode);
    const reviseBtn = el("button", "ytn-btn", "Revise notes");
    reviseBtn.addEventListener("click", openRevisionMode);
    const libraryBtn = el("button", "ytn-btn", "Library");
    libraryBtn.addEventListener("click", openAllVideosBrowser);
    [aiBtn, reviewBtn, reviseBtn, libraryBtn].forEach(b => actions.appendChild(b));

    body.appendChild(createPetCard());
    body.appendChild(composer);
    body.appendChild(notesSection);
    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);
    document.body.appendChild(panel);
}

createNoteBox();
refreshForCurrentPage();

// YouTube is a single-page app: moving to another video doesn't reload the page,
// so the content script isn't re-run. YouTube fires this event after each navigation.
document.addEventListener("yt-navigate-finish", refreshForCurrentPage);

function refreshForCurrentPage(){
    const box = document.getElementById("yt-notes-box");
    const onVideoPage = location.pathname === "/watch" && getVideoId();
    if (box) box.style.display = onVideoPage ? "flex" : "none";
    if (onVideoPage) {
        renderNotes();
        backfillVideoTitle();
    }
}

async function renderNotes(){
    const list = document.getElementById("yt-notes-list");
    if (!list) return;

    const searchBox = document.getElementById("ytn-search");
    const searchTerm = searchBox ? searchBox.value : "";

    let notes = await getNotesForCurrentVideo();
    const totalNotes = notes.length;

    if (searchTerm.trim() !== "") {
        const term = searchTerm.toLowerCase();
        notes = notes.filter(note =>
            note.text.toLowerCase().includes(term) ||
            (note.tag && note.tag.toLowerCase().includes(term))
        );
    }

    notes.sort((a, b) => sortMode === "timestamp" ? a.seconds - b.seconds : b.createdAt - a.createdAt);

    const cards = await getFlashcardsForCurrentVideo();
    const notesWithCard = new Set(cards.map(c => c.noteId));

    list.textContent = "";
    if (notes.length === 0) {
        list.appendChild(el("div", "ytn-empty", totalNotes === 0
            ? "No notes yet. Pause at a moment worth remembering ✿"
            : "Nothing matches that search ☁"));
    }

    notes.forEach(note => {
        const item = el("div", "ytn-note");

        const time = el("button", "ytn-time", note.timestamp);
        time.title = "Jump to this moment";
        time.addEventListener("click", () => seekTo(note.seconds));

        const noteActions = el("div", "ytn-note-actions");
        const hasCard = notesWithCard.has(note.id);
        const cardBtn = el("button", hasCard ? "ytn-mini ytn-mini-done" : "ytn-mini", hasCard ? "✓ Card" : "+ Card");
        cardBtn.title = hasCard ? "Add another flashcard" : "Create a flashcard";
        cardBtn.addEventListener("click", () => openFlashcardEditor(note, note.text));
        const deleteBtn = el("button", "ytn-mini", "Delete");
        deleteBtn.addEventListener("click", () => deleteNote(note.id));
        noteActions.appendChild(cardBtn);
        noteActions.appendChild(deleteBtn);

        item.appendChild(time);
        item.appendChild(makeNoteMain(note));
        item.appendChild(noteActions);
        list.appendChild(item);
    });

    updateDueCount(cards);
}

async function updateDueCount(cards){
    if (!cards) cards = await getFlashcardsForCurrentVideo();
    const due = cards.filter(isDue).length;
    const moodChanged = (due > 0) !== (lastDueCount > 0);
    lastDueCount = due;
    if (moodChanged || !document.getElementById("ytn-pet-bubble")?.textContent) renderPet();
    const badge = document.getElementById("ytn-due-badge");
    const reviewBtn = document.getElementById("yt-review-btn");
    if (badge) {
        badge.hidden = due === 0;
        badge.textContent = `${due} due`;
    }
    if (reviewBtn) reviewBtn.textContent = due > 0 ? `Review cards (${due})` : "Review cards";
}

// ---------- Flashcards ----------
async function saveFlashcard(question, answer, videoId, noteId, source = "manual"){
    const card = {
        id: crypto.randomUUID(),
        videoId: videoId,
        noteId: noteId,
        question: question,
        answer: answer,
        status: "new",
        source: source,         // "manual" or "ai"
        box: 1,
        nextReview: Date.now(), // a new card is due straight away
        createdAt: Date.now()
    };

    const result = await chrome.storage.local.get("flashcards");
    const cards = result.flashcards || [];
    cards.push(card);
    await chrome.storage.local.set({ flashcards: cards });
}

async function getFlashcardsForCurrentVideo(){
    const result = await chrome.storage.local.get("flashcards");
    const allCards = result.flashcards || [];
    const currentVideoId = getVideoId();
    return allCards.filter(card => card.videoId === currentVideoId);
}

function openFlashcardEditor(note, defaultAnswer){
    const { body, close, addFooter } = createModal("Create flashcard");

    body.appendChild(el("div", "ytn-hint", `From your note at ${note.timestamp}`));

    const qWrap = el("div");
    qWrap.appendChild(el("div", "ytn-label", "Question"));
    const qInput = el("textarea", "ytn-textarea");
    qInput.placeholder = "e.g. Why don't action and reaction forces cancel?";
    qWrap.appendChild(qInput);

    const aWrap = el("div");
    aWrap.appendChild(el("div", "ytn-label", "Answer"));
    const aInput = el("textarea", "ytn-textarea");
    aInput.value = defaultAnswer || "";
    aWrap.appendChild(aInput);

    body.appendChild(qWrap);
    body.appendChild(aWrap);

    const foot = addFooter();
    const cancelBtn = el("button", "ytn-btn ytn-btn-ghost", "Cancel");
    const saveBtn = el("button", "ytn-btn ytn-btn-primary", "Save flashcard");
    foot.appendChild(cancelBtn);
    foot.appendChild(saveBtn);

    cancelBtn.addEventListener("click", close);
    saveBtn.addEventListener("click", async () => {
        const question = qInput.value.trim();
        const answer = aInput.value.trim();
        if (question === "" || answer === "") {
            showToast("Add both a question and an answer.");
            return;
        }
        await saveFlashcard(question, answer, note.videoId, note.id);
        close();
        renderNotes();
        showToast("Flashcard saved ✧");
    });

    qInput.focus();
}

async function openReviewMode(){
    const allCards = await getFlashcardsForCurrentVideo();
    if (allCards.length === 0) {
        showToast("No flashcards on this video yet. Create one from a note, or use AI flashcards.");
        return;
    }

    // Review only what's due. If nothing is due, allow extra practice on everything.
    const dueCards = allCards.filter(isDue);
    const cards = dueCards.length > 0 ? dueCards : allCards;
    const sessionLabel = dueCards.length > 0 ? "Due today" : "All caught up ☾ extra practice";

    let index = 0;
    let showingAnswer = false;

    const { body, close, onClose, addFooter } = createModal("Review flashcards");

    const progress = el("div", "ytn-progress");
    const progressFill = el("div");
    progress.appendChild(progressFill);
    const meta = el("div", "ytn-meta");
    const metaLeft = el("span");
    const metaRight = el("span");
    meta.appendChild(metaLeft);
    meta.appendChild(metaRight);

    const card = el("div", "ytn-card");
    const cardSide = el("div", "ytn-card-side");
    const cardText = el("div", "ytn-card-text");
    card.appendChild(cardSide);
    card.appendChild(cardText);

    body.appendChild(progress);
    body.appendChild(meta);
    body.appendChild(card);
    body.appendChild(el("div", "ytn-hint", "Space to flip · 1 = Again · 2 = Got it · ← → to move"));

    const foot = addFooter();
    foot.style.justifyContent = "space-between";
    const navWrap = el("div", "ytn-row");
    const prevBtn = el("button", "ytn-btn ytn-btn-ghost", "←");
    prevBtn.title = "Previous";
    const nextBtn = el("button", "ytn-btn ytn-btn-ghost", "→");
    nextBtn.title = "Next";
    navWrap.appendChild(prevBtn);
    navWrap.appendChild(nextBtn);
    const gradeWrap = el("div", "ytn-row");
    const unknownBtn = el("button", "ytn-btn ytn-btn-again", "Again");
    unknownBtn.title = "Didn't know it: back to box 1";
    const knownBtn = el("button", "ytn-btn ytn-btn-good", "Got it");
    knownBtn.title = "Knew it: move up a box";
    gradeWrap.appendChild(unknownBtn);
    gradeWrap.appendChild(knownBtn);
    foot.appendChild(navWrap);
    foot.appendChild(gradeWrap);

    function renderCard(){
        const current = cards[index];
        showingAnswer = false;
        cardSide.textContent = "Question";
        cardText.textContent = current.question;
        metaLeft.textContent = `${sessionLabel} · ${index + 1} of ${cards.length}`;
        metaRight.textContent = `Box ${current.box || 1} of 5`;
        progressFill.style.width = `${((index + 1) / cards.length) * 100}%`;
    }

    function flip(){
        const current = cards[index];
        showingAnswer = !showingAnswer;
        card.classList.remove("ytn-flip");
        void card.offsetWidth; // restarts the CSS animation
        card.classList.add("ytn-flip");
        cardSide.textContent = showingAnswer ? "Answer" : "Question";
        cardText.textContent = showingAnswer ? current.answer : current.question;
    }

    function move(step){
        index = (index + step + cards.length) % cards.length;
        renderCard();
    }

    async function markStatus(known){
        const scheduled = scheduleCard(cards[index], known);
        cards[index] = scheduled;
        const result = await chrome.storage.local.get("flashcards");
        const storedCards = result.flashcards || [];
        const updated = storedCards.map(c => c.id === scheduled.id ? scheduled : c);
        await chrome.storage.local.set({ flashcards: updated });
        awardXp(known ? XP.review + XP.knownBonus : XP.review);
        move(1);
    }

    card.addEventListener("click", flip);
    prevBtn.addEventListener("click", () => move(-1));
    nextBtn.addEventListener("click", () => move(1));
    knownBtn.addEventListener("click", () => markStatus(true));
    unknownBtn.addEventListener("click", () => markStatus(false));

    // Keyboard shortcuts. Captured first and stopped, so YouTube's own
    // shortcuts (space = pause, arrows = seek) don't fire while reviewing.
    function onKey(e){
        const handlers = {
            " ": flip,
            "1": () => markStatus(false),
            "2": () => markStatus(true),
            "ArrowLeft": () => move(-1),
            "ArrowRight": () => move(1)
        };
        if (handlers[e.key]) {
            e.preventDefault();
            e.stopPropagation();
            handlers[e.key]();
        }
    }
    window.addEventListener("keydown", onKey, true);
    onClose(() => {
        window.removeEventListener("keydown", onKey, true);
        updateDueCount();
    });

    renderCard();
}

// ---------- Revision mode ----------
async function openRevisionMode(){
    // Loaded once per session and written back as a whole. An earlier version
    // re-read storage on every click, so rapid clicks overwrote each other's saves.
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const notes = allNotes
        .filter(note => note.videoId === getVideoId())
        .sort((a, b) => a.seconds - b.seconds);
    if (notes.length === 0) {
        showToast("No notes on this video yet.");
        return;
    }

    let index = 0;
    const { body, addFooter } = createModal("Revise notes");

    const progress = el("div", "ytn-progress");
    const progressFill = el("div");
    progress.appendChild(progressFill);
    const meta = el("div", "ytn-meta");
    const metaLeft = el("span");
    const metaRight = el("span");
    meta.appendChild(metaLeft);
    meta.appendChild(metaRight);

    const card = el("div", "ytn-card");
    card.style.cursor = "default";
    const timeBtn = el("button", "ytn-time", "");
    timeBtn.style.alignSelf = "center";
    timeBtn.title = "Jump to this moment";
    const noteText = el("div", "ytn-card-text");
    card.appendChild(timeBtn);
    card.appendChild(noteText);

    body.appendChild(progress);
    body.appendChild(meta);
    body.appendChild(card);

    const foot = addFooter();
    foot.style.justifyContent = "space-between";
    const navWrap = el("div", "ytn-row");
    const prevBtn = el("button", "ytn-btn ytn-btn-ghost", "←");
    const nextBtn = el("button", "ytn-btn ytn-btn-ghost", "→");
    navWrap.appendChild(prevBtn);
    navWrap.appendChild(nextBtn);
    const markWrap = el("div", "ytn-row");
    const revisitBtn = el("button", "ytn-btn ytn-btn-again", "Revisit later");
    const masteredBtn = el("button", "ytn-btn ytn-btn-good", "Mastered");
    markWrap.appendChild(revisitBtn);
    markWrap.appendChild(masteredBtn);
    foot.appendChild(navWrap);
    foot.appendChild(markWrap);

    const statusLabels = { new: "Not reviewed", mastered: "Mastered", revisit: "Revisit later" };

    function renderNote(){
        const note = notes[index];
        const status = note.revisionStatus || "new";
        metaLeft.textContent = `Note ${index + 1} of ${notes.length}`;
        metaRight.textContent = statusLabels[status] || status;
        timeBtn.textContent = note.timestamp;
        noteText.textContent = note.text;
        progressFill.style.width = `${((index + 1) / notes.length) * 100}%`;
    }

    function move(step){
        index = (index + step + notes.length) % notes.length;
        renderNote();
    }

    async function markAndAdvance(status){
        notes[index].revisionStatus = status;
        await chrome.storage.local.set({ notes: allNotes });
        move(1);
    }

    timeBtn.addEventListener("click", () => seekTo(notes[index].seconds));
    prevBtn.addEventListener("click", () => move(-1));
    nextBtn.addEventListener("click", () => move(1));
    masteredBtn.addEventListener("click", () => markAndAdvance("mastered"));
    revisitBtn.addEventListener("click", () => markAndAdvance("revisit"));

    renderNote();
}

// ---------- Export ----------
function downloadJson(data, filename){
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

async function exportAllData(){
    const { notes = [], flashcards = [] } = await chrome.storage.local.get(["notes", "flashcards"]);
    downloadJson({ exportedAt: new Date().toISOString(), notes, flashcards }, `yt-notes-backup-${Date.now()}.json`);
}

async function exportVideoData(videoId, videoTitle){
    const { notes = [], flashcards = [] } = await chrome.storage.local.get(["notes", "flashcards"]);
    downloadJson({
        exportedAt: new Date().toISOString(),
        videoId: videoId,
        videoTitle: videoTitle,
        notes: notes.filter(n => n.videoId === videoId),
        flashcards: flashcards.filter(c => c.videoId === videoId)
    }, `yt-notes-${videoId}.json`);
}

// ---------- Library across all videos ----------
async function getAllNotesGrouped(){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];

    const groups = {};
    allNotes.forEach(note => {
        if (!groups[note.videoId]) {
            groups[note.videoId] = {
                videoId: note.videoId,
                videoTitle: note.videoTitle || note.videoId,
                notes: []
            };
        }
        groups[note.videoId].notes.push(note);
    });

    return Object.values(groups);
}

async function openAllVideosBrowser(){
    const groups = await getAllNotesGrouped();
    if (groups.length === 0) {
        showToast("No notes saved yet on any video.");
        return;
    }

    const { body, addFooter } = createModal("Library");
    const foot = addFooter();
    const exportAllBtn = el("button", "ytn-btn", "Export everything (JSON)");
    exportAllBtn.addEventListener("click", exportAllData);
    foot.appendChild(exportAllBtn);

    function renderVideoList(){
        body.textContent = "";
        body.appendChild(el("div", "ytn-hint", `${groups.length} video(s) with notes`));
        groups.forEach(group => {
            const row = el("div", "ytn-video-row");
            row.appendChild(el("div", "ytn-video-title", group.videoTitle));
            row.appendChild(el("div", "ytn-hint", `${group.notes.length} note(s)`));
            row.addEventListener("click", () => renderNotesForVideo(group));
            body.appendChild(row);
        });
    }

    function renderNotesForVideo(group){
        body.textContent = "";

        const topRow = el("div", "ytn-row");
        topRow.style.justifyContent = "space-between";
        const backBtn = el("button", "ytn-btn ytn-btn-ghost", "← All videos");
        backBtn.addEventListener("click", renderVideoList);
        const exportVideoBtn = el("button", "ytn-btn", "Export this video");
        exportVideoBtn.addEventListener("click", () => exportVideoData(group.videoId, group.videoTitle));
        topRow.appendChild(backBtn);
        topRow.appendChild(exportVideoBtn);

        body.appendChild(topRow);
        body.appendChild(el("div", "ytn-video-title", group.videoTitle));

        const list = el("div", "ytn-list");
        list.style.maxHeight = "none";
        group.notes
            .slice()
            .sort((a, b) => a.seconds - b.seconds)
            .forEach(note => {
                const item = el("div", "ytn-note");
                const time = el("button", "ytn-time", note.timestamp);
                time.title = "Open the video at this moment";
                time.addEventListener("click", () => openVideoAt(note.videoId, note.seconds));
                item.appendChild(time);
                item.appendChild(makeNoteMain(note));
                list.appendChild(item);
            });
        body.appendChild(list);
    }

    renderVideoList();
}

// ---------- Quick cards (no AI, works offline) ----------
// Fallback for when the AI can't be reached. Builds simple cards from the note itself:
//   "Ribosome: makes proteins"      -> Q: What is Ribosome?   A: makes proteins (formulas with "=" become fill-in-the-blank)
//   "Mitochondria is the powerhouse" -> Q: What is Mitochondria? A: the powerhouse
//   anything else with 4+ words      -> fill in the blank, hiding the longest key word
const STOP_WORDS = new Set(["about", "after", "also", "because", "before", "being", "between", "could", "every", "from", "have", "into", "only", "other", "should", "some", "such", "than", "that", "their", "them", "then", "there", "these", "they", "this", "those", "very", "were", "what", "when", "where", "which", "while", "with", "would", "your"]);

function quickCardFromNote(note){
    const text = note.text.trim().replace(/\s+/g, " ");

    // "term: meaning", "term - meaning", "term → meaning"
    // ("=" is left out on purpose: "F = ma" is a formula, not a definition, so it becomes a fill-in-the-blank)
    const split = text.match(/^([^=]{2,60}?)\s*(?::|→|->|—| - )\s*(.{3,})$/);
    if (split) {
        return { question: `What is ${split[1].trim()}?`, answer: split[2].trim() };
    }
    // "term is/are/means meaning"
    const verb = text.match(/^(.{2,50}?)\s+(is|are|means)\s+(.{3,})$/i);
    if (verb) {
        const lead = verb[2].toLowerCase() === "are" ? "What are" : verb[2].toLowerCase() === "means" ? "What does" : "What is";
        const tail = verb[2].toLowerCase() === "means" ? " mean?" : "?";
        return { question: `${lead} ${verb[1].trim()}${tail}`, answer: verb[3].trim() };
    }
    // Fill in the blank: hide the longest meaningful word
    const words = text.split(" ");
    if (words.length < 4) return null;
    const key = words
        .map(w => w.replace(/[^\p{L}\p{N}-]/gu, ""))
        .filter(w => w.length >= 4 && !STOP_WORDS.has(w.toLowerCase()))
        .sort((a, b) => b.length - a.length)[0];
    if (!key) return null;
    return { question: `Fill in the blank: ${text.replace(key, "_____")}`, answer: key };
}

function quickCardsFromNotes(notes){
    return notes
        .map(note => {
            const card = quickCardFromNote(note);
            return card ? { ...card, noteId: note.id, timestamp: note.timestamp } : null;
        })
        .filter(Boolean);
}

// ---------- AI flashcard suggestions ----------
// Sends this video's notes (only ones that don't already have a flashcard) to the
// background worker, which asks Gemini or OpenAI for question/answer pairs. Nothing is saved
// automatically: the student reviews each suggestion and keeps only the good ones.
async function openAiGenerator(){
    const notes = await getNotesForCurrentVideo();
    const cards = await getFlashcardsForCurrentVideo();
    const notesWithCard = new Set(cards.map(c => c.noteId));
    const pending = notes
        .filter(n => !notesWithCard.has(n.id))
        .sort((a, b) => a.seconds - b.seconds);

    if (pending.length === 0) {
        showToast(notes.length === 0
            ? "Write a few notes on this video first."
            : "Every note on this video already has a flashcard.");
        return;
    }

    const { body, close, addFooter } = createModal("AI flashcard suggestions");

    const statusRow = el("div", "ytn-row");
    const spinner = el("div", "ytn-spinner");
    const status = el("div", "ytn-status", `Reading your ${pending.length} note(s) and writing questions…`);
    statusRow.appendChild(spinner);
    statusRow.appendChild(status);
    body.appendChild(statusRow);

    // Progress messages, so a slow response never looks frozen.
    const progressSteps = [
        [6000, "Still writing… Google's servers can be slow, so I'm retrying automatically"],
        [18000, "Almost there… trying another AI model"],
        [35000, "This is taking longer than usual. Hang on a little more ☾"]
    ];
    const progressTimers = progressSteps.map(([ms, text]) => setTimeout(() => { status.textContent = text; }, ms));

    let response;
    try {
        response = await chrome.runtime.sendMessage({
            type: "GENERATE_FLASHCARDS",
            videoTitle: getVideoTitle(),
            notes: pending.map(n => ({ id: n.id, timestamp: n.timestamp, text: n.text }))
        });
    } catch (e) {
        response = { ok: false, error: "The extension was reloaded. Refresh this YouTube tab and try again." };
    }

    progressTimers.forEach(clearTimeout);
    spinner.remove();

    // When the AI can't help, offer quick cards built from the notes instead, so it never dead-ends.
    function offerQuickCards(message){
        status.textContent = message;
        status.classList.add("ytn-status-error");
        const quick = quickCardsFromNotes(pending);
        if (quick.length === 0) return;
        const foot = addFooter();
        const quickBtn = el("button", "ytn-btn ytn-btn-primary", "Make quick cards without AI");
        foot.appendChild(quickBtn);
        quickBtn.addEventListener("click", () => {
            quickBtn.remove();
            status.classList.remove("ytn-status-error");
            showSuggestions(quick, "quick",
                `${quick.length} quick card(s) made from your notes, no AI needed. Untick any you don't want.`);
        });
    }

    if (!response || !response.ok) {
        offerQuickCards((response && response.error) || "Something went wrong. Try again.");
        return;
    }
    if (response.cards.length === 0) {
        offerQuickCards("The AI couldn't make useful questions from these notes. Try writing fuller notes.");
        return;
    }

    const providerName = response.provider === "openai" ? "OpenAI" : "Gemini";
    showSuggestions(response.cards, "ai",
        `${response.cards.length} suggestion(s) from ${providerName}. Untick any you don't want to keep.`);

    function showSuggestions(suggestedCards, source, message){
    status.textContent = message;
    const response = { cards: suggestedCards };


    const checkboxes = [];
    response.cards.forEach(card => {
        const row = el("label", "ytn-suggestion");
        const check = el("input");
        check.type = "checkbox";
        check.checked = true;
        checkboxes.push({ check, card });

        const text = el("div");
        const q = el("div", "ytn-q", card.question);
        const a = el("div", "ytn-a", card.answer);
        text.appendChild(q);
        text.appendChild(a);
        if (card.timestamp) {
            const from = el("div", "ytn-hint", `From note at ${card.timestamp}`);
            from.style.marginTop = "6px";
            text.appendChild(from);
        }

        row.appendChild(check);
        row.appendChild(text);
        body.appendChild(row);
    });

    const foot = addFooter();
    const cancelBtn = el("button", "ytn-btn ytn-btn-ghost", "Cancel");
    const saveBtn = el("button", "ytn-btn ytn-btn-primary", `Save ${checkboxes.length} flashcards`);
    foot.appendChild(cancelBtn);
    foot.appendChild(saveBtn);

    const updateSaveLabel = () => {
        const n = checkboxes.filter(c => c.check.checked).length;
        saveBtn.textContent = `Save ${n} flashcard${n === 1 ? "" : "s"}`;
        saveBtn.disabled = n === 0;
    };
    checkboxes.forEach(c => c.check.addEventListener("change", updateSaveLabel));

    cancelBtn.addEventListener("click", close);
    saveBtn.addEventListener("click", async () => {
        const chosen = checkboxes.filter(c => c.check.checked).map(c => c.card);
        for (const card of chosen) {
            await saveFlashcard(card.question, card.answer, getVideoId(), card.noteId, source);
        }
        close();
        renderNotes();
        showToast(`Saved ${chosen.length} of ${checkboxes.length} ${source === "ai" ? "AI" : "quick"} flashcards ✧`);
    });
    }
}
