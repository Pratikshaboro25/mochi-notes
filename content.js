// Mochi Notes: content script (the on-page interface)
// Runs on YouTube watch pages and in the browser demo. Builds the study panel, notes, flashcards,
// review sessions, AI suggestions and summaries with plain DOM code (no framework).
// Logic that doesn't need the page lives in lib/ (spaced repetition, TF-IDF duplicates,
// AI prompts and validation, XP rules, storage) so it can be unit-tested.

// ---------- Styles ----------
// All styles live in one stylesheet with "ytn-" prefixed class names, so they don't clash with
// YouTube's CSS. Sizes are in px because YouTube sets the root font size to 10px.
const STYLES = `
.ytn-root, .ytn-root * { box-sizing: border-box; }
.ytn-root {
    --ytn-paper: #fbf8f3; --ytn-paper-2: #f4efe7; --ytn-ink: #4a4453; --ytn-muted: #716a7c; --ytn-line: #e8e1d7;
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
.ytn-textarea::placeholder, .ytn-input::placeholder { color: #8f879a; font-style: italic; }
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
.ytn-btn-primary { background: linear-gradient(135deg, #7a68b6, #7562b0); border-color: transparent; color: #fff; }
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
.ytn-tag-important { background: var(--ytn-peach-soft); color: #9a4a2c; }
.ytn-tag-important::before { content: "✦"; }
.ytn-tag-revision { background: var(--ytn-sage-soft); color: #3e6836; }
.ytn-tag-revision::before { content: "↻"; }
.ytn-tag-doubt { background: var(--ytn-sky-soft); color: #35607f; }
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
.ytn-btn-again { background: var(--ytn-peach-soft); color: #9a4a2c; border-color: transparent; }
.ytn-btn-good { background: var(--ytn-sage-soft); color: #3e6836; border-color: transparent; }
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
/* ---- v0.4 additions: tabs, chips, editable suggestions, progress, accessibility ---- */
.ytn-panel { width: 340px; }
@media (max-width: 760px) { .ytn-panel { width: calc(100vw - 24px); right: 12px; top: auto; bottom: 12px; max-height: 70vh; } }
.ytn-tabs { display: flex; gap: 4px; padding: 4px; background: var(--ytn-paper-2); border-radius: 999px; }
.ytn-tab { flex: 1; border: none; background: none; font: inherit; font-weight: 600; font-size: 12px; color: var(--ytn-muted); padding: 6px 8px; border-radius: 999px; cursor: pointer; }
.ytn-tab[aria-selected="true"] { background: #fff; color: #5a4f6e; box-shadow: var(--ytn-soft-shadow); }
.ytn-tab:focus-visible { outline: 2px solid #9d8ccf; outline-offset: 1px; }
.ytn-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.ytn-list { max-height: 260px; }
.ytn-note { flex-wrap: wrap; }
.ytn-note-actions { position: static; opacity: 1; pointer-events: auto; box-shadow: none; border: none; background: none; padding: 0; margin-left: auto; flex-basis: 100%; justify-content: flex-end; margin-top: -2px; }
.ytn-note .ytn-mini { color: var(--ytn-muted); }
.ytn-note:hover .ytn-mini, .ytn-note:focus-within .ytn-mini { color: var(--ytn-muted); }
.ytn-chip { display: inline-block; margin: 5px 4px 0 0; font-size: 10.5px; font-weight: 600; padding: 1px 9px; border-radius: 999px; background: var(--ytn-paper-2); color: #625b6e; }
.ytn-chip-topic { background: #f3eefc; color: #6d5ca8; }
.ytn-chip-ai { background: var(--ytn-lavender-soft); color: #6d5ca8; }
.ytn-chip-quick, .ytn-chip-sample { background: var(--ytn-sky-soft); color: #35607f; }
.ytn-chip-due, .ytn-chip-new { background: var(--ytn-peach-soft); color: #9a4a2c; }
.ytn-chip-mastered { background: var(--ytn-sage-soft); color: #3e6836; }
.ytn-chip-struggling { background: #fde8e4; color: #9a3a2d; }
.ytn-card-item { padding: 10px 12px; background: #fff; border: 1px solid var(--ytn-line); border-radius: 16px; }
.ytn-card-item .ytn-q { font-weight: 600; }
.ytn-warn { margin-top: 6px; font-size: 11.5px; line-height: 1.4; padding: 6px 10px; border-radius: 12px; background: #fff6e6; color: #8a5a14; }
.ytn-info { margin-top: 6px; font-size: 11.5px; line-height: 1.4; padding: 6px 10px; border-radius: 12px; background: var(--ytn-sky-soft); color: #35607f; }
.ytn-banner { font-size: 12px; line-height: 1.45; padding: 8px 12px; border-radius: 14px; background: var(--ytn-lavender-soft); color: #5a4f6e; }
.ytn-banner-demo { background: var(--ytn-sky-soft); color: #2f5e85; }
.ytn-suggestion { flex-direction: column; gap: 8px; cursor: default; }
.ytn-suggestion-top { display: flex; gap: 10px; align-items: flex-start; }
.ytn-suggestion .ytn-textarea { min-height: 44px; font-size: 13px; }
.ytn-suggestion.ytn-off { opacity: 0.55; }
.ytn-quote { font-size: 11.5px; color: var(--ytn-muted); border-left: 3px solid var(--ytn-line); padding-left: 8px; }
.ytn-field-label { font-size: 11px; font-weight: 600; color: var(--ytn-muted); margin: 2px 0 3px; }
.ytn-ai-block { padding: 12px; background: #fff; border: 1px solid #e3dcf4; border-radius: 16px; }
.ytn-ai-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; color: #6d5ca8; }
.ytn-ai-block h4 { margin: 10px 0 4px; font-family: var(--ytn-serif); font-style: italic; font-weight: normal; font-size: 13px; color: #5a4f6e; }
.ytn-ai-block ul { margin: 0; padding-left: 18px; }
.ytn-ai-block li { margin: 2px 0; }
.ytn-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.ytn-stat { background: #fff; border: 1px solid var(--ytn-line); border-radius: 14px; padding: 8px 10px; }
.ytn-stat b { display: block; font-size: 17px; }
.ytn-stat span { font-size: 11px; color: var(--ytn-muted); }
.ytn-table { width: 100%; border-collapse: collapse; font-size: 12px; background: #fff; border-radius: 12px; overflow: hidden; }
.ytn-table th, .ytn-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--ytn-line); }
.ytn-table th { font-weight: 600; color: var(--ytn-muted); background: var(--ytn-paper-2); }
.ytn-table td.ytn-num, .ytn-table th.ytn-num { text-align: right; font-variant-numeric: tabular-nums; }
.ytn-bars { display: flex; align-items: flex-end; gap: 3px; height: 60px; padding: 6px 4px 0; background: #fff; border: 1px solid var(--ytn-line); border-radius: 12px; }
.ytn-bars > div { flex: 1; background: linear-gradient(180deg, #b4a5e2, #9a88cc); border-radius: 4px 4px 0 0; min-height: 1px; }
.ytn-bars > div.ytn-zero { background: var(--ytn-line); }
.ytn-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ytn-modal { width: 480px; max-height: 86vh; }
.ytn-modal-wide { width: 560px; }
.ytn-check { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; }
.ytn-check input { margin-top: 3px; accent-color: #9a88cc; }
.ytn-done { text-align: center; padding: 10px 0; }
.ytn-done b { font-family: var(--ytn-serif); font-style: italic; font-weight: normal; font-size: 22px; color: #5a4f6e; display: block; margin-bottom: 4px; }
.ytn-link { background: none; border: none; padding: 0; font: inherit; color: #6d5ca8; text-decoration: underline; cursor: pointer; }
.ytn-select-sm { width: auto; padding: 4px 8px; font-size: 12px; border-radius: 10px; }
`;

function injectStyles() {
    if (document.getElementById("ytn-styles")) return;
    const style = document.createElement("style");
    style.id = "ytn-styles";
    style.textContent = STYLES;
    (document.head || document.documentElement).appendChild(style);
}

// ---------- Small helpers ----------
const Host = window.MochiHost;
const SRS = window.MochiSRS;
const Game = window.MochiGame;
const AIlib = window.MochiAI;
const Sim = window.MochiSimilarity;
const Quick = window.MochiQuick;
// The browser demo supplies its own stand-in (MochiChrome) so it never touches real extension data.
const ext = window.MochiChrome || chrome;
// Changes are sent to the one store in the background worker, so tabs can't overwrite each
// other; reads come straight from storage.
const store = window.MochiStore.createClient(msg => ext.runtime.sendMessage(msg));
const readStore = keys => ext.storage.local.get(keys);
const IS_DEMO = Boolean(window.MochiDemo);
const CONSENT_VERSION = 1;
const PROVIDER_NAMES = { gemini: "Google Gemini", openai: "OpenAI", demo: "demo samples" };
const SOURCE_LABELS = { ai: "AI", quick: "quick card", manual: "yours", sample: "sample" };
const TAGS = [["none", "No tag"], ["important", "Important"], ["revision", "Revision"], ["doubt", "Doubt"]];

// Creates an element with a class and text. Text is always set with textContent,
// so anything a student types (or an AI returns) is shown as text and never runs as HTML.
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

function button(label, className = "ytn-btn", onClick, attrs = {}) {
    const b = el("button", className, label);
    b.type = "button";
    Object.entries(attrs).forEach(([k, v]) => b.setAttribute(k, v));
    if (onClick) b.addEventListener("click", onClick);
    return b;
}

function textarea(value, placeholder, label) {
    const t = el("textarea", "ytn-textarea");
    t.value = value || "";
    if (placeholder) t.placeholder = placeholder;
    if (label) t.setAttribute("aria-label", label);
    return t;
}

function plural(n, word, many) {
    return `${n} ${n === 1 ? word : (many || `${word}s`)}`;
}

function showToast(message) {
    document.querySelectorAll(".ytn-toast").forEach(t => t.remove());
    const toast = el("div", "ytn-toast", message);
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2800);
}

function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function formatDate(ms) {
    return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function pct(x) {
    return x === null || x === undefined ? "–" : `${Math.round(x * 100)}%`;
}

// ---------- Modal ----------
// Title bar, scrollable body, optional footer. Closes on ×, Escape or a click outside.
// Focus moves into the dialog, Tab stays inside it, and focus returns where it was on close.
function createModal(title, options = {}) {
    const previousFocus = document.activeElement;
    const overlay = el("div", "ytn-root ytn-overlay");
    const modal = el("div", `ytn-modal${options.wide ? " ytn-modal-wide" : ""}`);
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const titleId = `ytn-title-${Math.random().toString(36).slice(2)}`;
    modal.setAttribute("aria-labelledby", titleId);
    const head = el("div", "ytn-modal-head");
    const titleEl = el("div", "ytn-modal-title", title);
    titleEl.id = titleId;
    const closeBtn = button("×", "ytn-icon-btn", null, { "aria-label": "Close dialog", title: "Close (Esc)" });
    head.append(titleEl, closeBtn);
    const body = el("div", "ytn-modal-body");
    const foot = el("div", "ytn-modal-foot");
    modal.append(head, body);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const closeHandlers = [];
    let closed = false;
    function close() {
        if (closed) return;
        closed = true;
        window.removeEventListener("keydown", onKey, true);
        overlay.remove();
        closeHandlers.forEach(fn => fn());
        if (previousFocus && previousFocus.focus) previousFocus.focus();
    }
    function onKey(e) {
        if (e.key === "Escape") { e.stopPropagation(); close(); return; }
        if (e.key === "Tab") {
            const items = [...modal.querySelectorAll("button, textarea, input, select, [tabindex='0']")].filter(x => !x.disabled && x.offsetParent !== null);
            if (items.length === 0) return;
            const first = items[0], last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    }
    window.addEventListener("keydown", onKey, true);
    // Keys pressed inside the dialog stop here, so YouTube's shortcuts (k, j, l, f...) don't fire.
    overlay.addEventListener("keydown", e => e.stopPropagation());
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("mousedown", e => { if (e.target === overlay) close(); });
    setTimeout(() => (modal.querySelector("textarea, input, .ytn-btn-primary") || closeBtn).focus(), 30);

    return {
        modal, body, close,
        isClosed: () => closed,
        setTitle: t => { titleEl.textContent = t; },
        onClose: fn => closeHandlers.push(fn),
        footer() { if (!foot.parentNode) modal.appendChild(foot); foot.textContent = ""; return foot; },
        clearFooter() { foot.remove(); }
    };
}

function confirmDialog(title, message, confirmLabel = "Delete") {
    return new Promise(resolve => {
        const m = createModal(title);
        m.body.appendChild(el("div", null, message));
        const foot = m.footer();
        let answered = false;
        foot.append(
            button("Cancel", "ytn-btn ytn-btn-ghost", () => { answered = true; m.close(); resolve(false); }),
            button(confirmLabel, "ytn-btn ytn-btn-primary", () => { answered = true; m.close(); resolve(true); })
        );
        m.onClose(() => { if (!answered) resolve(false); });
    });
}

// ---------- Data access ----------
async function getData() {
    const { notes = [], flashcards = [], reviewLog = [], summaries = {} } = await readStore(["notes", "flashcards", "reviewLog", "summaries"]);
    return { notes, flashcards, reviewLog, summaries };
}

async function videoData() {
    const data = await getData();
    const id = Host.getVideoId();
    return {
        ...data,
        videoNotes: data.notes.filter(n => n.videoId === id),
        videoCards: data.flashcards.filter(c => c.videoId === id),
        summary: data.summaries[id] || null
    };
}

function topicsFrom(notes) {
    return [...new Set(notes.map(n => (n.topic || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// ---------- Study pet (Mochi) ----------
// XP rules live in lib/gamification.js. Mochi's art is fixed SVG built from constants
// (no user text), so it is the one place innerHTML is used.
const PET_NAME = "Mochi";
let lastDueCount = 0;

function petSvg(stage, mood) {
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

function petMessage(pet, mood) {
    if (!pet.xp) return `Hi! I'm ${PET_NAME}. I grow when you take notes and review cards that are due ✿`;
    const lines = {
        happy: ["You studied today. I'm so proud of you ✿", "My leaves feel bigger already", "Little and often is how we grow"],
        sleepy: [`${plural(lastDueCount, "card")} ${lastDueCount === 1 ? "is" : "are"} waiting… shall we? ☾`, "I get sleepy when cards pile up", "Just one quick review? For me?"],
        calm: ["Pause at a moment worth remembering", "Ready when you are ✧", "Notes help me grow"]
    };
    const options = lines[mood];
    return options[Math.floor(Math.random() * options.length)];
}

function createPetCard() {
    const card = el("div", "ytn-pet");
    const art = el("div", "ytn-pet-art");
    art.id = "ytn-pet-art";
    art.setAttribute("role", "button");
    art.setAttribute("tabindex", "0");
    art.setAttribute("aria-label", `Say hi to ${PET_NAME}`);
    const info = el("div", "ytn-pet-info");
    const nameRow = el("div", "ytn-pet-name");
    nameRow.appendChild(el("b", null, PET_NAME));
    const stage = el("span", "ytn-pet-stage");
    stage.id = "ytn-pet-stage";
    nameRow.appendChild(stage);
    const bubble = el("div", "ytn-bubble");
    bubble.id = "ytn-pet-bubble";
    bubble.setAttribute("aria-live", "polite");
    const xpBar = el("div", "ytn-xp");
    const xpFill = el("div");
    xpFill.id = "ytn-pet-xp";
    xpBar.appendChild(xpFill);
    const meta = el("div", "ytn-pet-meta");
    const xpText = el("span");
    xpText.id = "ytn-pet-xp-text";
    const streakText = el("span");
    streakText.id = "ytn-pet-streak";
    meta.append(xpText, streakText);
    info.append(nameRow, bubble, xpBar, meta);
    card.append(art, info);
    const sayHi = async () => renderPet(null, { hop: true });
    art.addEventListener("click", sayHi);
    art.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sayHi(); } });
    return card;
}

async function renderPet(pet, options = {}) {
    if (!pet) pet = (await readStore("pet")).pet || Game.emptyPet();
    const art = document.getElementById("ytn-pet-art");
    if (!art) return;
    const now = Date.now();
    const index = Game.stageIndex(pet.xp || 0);
    const mood = Game.mood(pet, lastDueCount, now);
    art.innerHTML = petSvg(index, mood);
    document.getElementById("ytn-pet-stage").textContent = `· ${Game.STAGES[index].name}`;
    document.getElementById("ytn-pet-bubble").textContent = options.message || petMessage(pet, mood);
    const next = Game.STAGES[index + 1];
    const fill = document.getElementById("ytn-pet-xp");
    const xpText = document.getElementById("ytn-pet-xp-text");
    if (next) {
        const progress = ((pet.xp || 0) - Game.STAGES[index].minXp) / (next.minXp - Game.STAGES[index].minXp);
        fill.style.width = `${Math.round(progress * 100)}%`;
        xpText.textContent = `${pet.xp || 0} / ${next.minXp} xp`;
    } else {
        fill.style.width = "100%";
        xpText.textContent = `${pet.xp} xp · grown`;
    }
    const streak = Game.currentStreak(pet, now);
    document.getElementById("ytn-pet-streak").textContent = streak > 0 ? `☀ ${plural(streak, "day")}` : "no streak yet";
    if (options.hop) {
        art.classList.remove("ytn-hop");
        void art.offsetWidth; // restarts the CSS animation
        art.classList.add("ytn-hop");
    }
}

// Shows XP that the store has already awarded (it decides XP together with the save itself).
function showXp(result) {
    if (!result || result.xp <= 0) return;
    if (result.grew) {
        renderPet(result.pet, { hop: true, message: `I grew! I'm ${Game.STAGES[result.stage].name} now ✿` });
        showToast(`${PET_NAME} grew into ${Game.STAGES[result.stage].name}! ✿`);
    } else {
        renderPet(result.pet, { hop: true });
    }
}

// ---------- Side panel ----------
let activeTab = "notes";
let sortMode = "timestamp";
let topicFilter = "";
let searchTerm = "";
// What the student is typing survives re-draws (another tab, the popup or a sync can trigger one).
const draft = { text: "", tag: "none", topic: null };

function createPanel() {
    injectStyles();
    const panel = el("div", "ytn-root ytn-panel");
    panel.id = "yt-notes-box";
    panel.setAttribute("role", "complementary");
    panel.setAttribute("aria-label", "Mochi study notes");

    const header = el("div", "ytn-header");
    const title = el("div", "ytn-title", "✿ study notes");
    const dueBadge = el("span", "ytn-badge");
    dueBadge.id = "ytn-due-badge";
    dueBadge.hidden = true;
    const collapseBtn = button("–", "ytn-icon-btn", null, { "aria-label": "Collapse panel", "aria-expanded": "true" });
    header.append(title, dueBadge, collapseBtn);
    function setCollapsed(collapsed) {
        panel.classList.toggle("ytn-collapsed", collapsed);
        collapseBtn.textContent = collapsed ? "+" : "–";
        collapseBtn.setAttribute("aria-label", collapsed ? "Expand panel" : "Collapse panel");
        collapseBtn.setAttribute("aria-expanded", String(!collapsed));
        ext.storage.local.set({ panelCollapsed: collapsed });
    }
    collapseBtn.addEventListener("click", () => setCollapsed(!panel.classList.contains("ytn-collapsed")));
    ext.storage.local.get("panelCollapsed").then(r => { if (r.panelCollapsed) setCollapsed(true); });

    const body = el("div", "ytn-body");
    if (IS_DEMO) body.appendChild(el("div", "ytn-banner ytn-banner-demo", "Demo mode: sample notes and flashcards, stored only in this tab. Nothing is sent to any AI."));
    body.appendChild(createPetCard());

    const tabs = el("div", "ytn-tabs");
    tabs.setAttribute("role", "tablist");
    const tabPanel = el("div");
    tabPanel.id = "ytn-tab-panel";
    tabPanel.setAttribute("role", "tabpanel");
    [["notes", "Notes"], ["cards", "Cards"], ["summary", "Summary"]].forEach(([key, label]) => {
        const t = button(label, "ytn-tab", () => { activeTab = key; renderTab(); }, { role: "tab", "data-tab": key, "aria-selected": String(key === activeTab) });
        tabs.appendChild(t);
    });
    body.append(tabs, tabPanel);

    const footer = el("div", "ytn-panel-foot");
    const actions = el("div", "ytn-grid");
    const reviewBtn = button("Review cards", "ytn-btn ytn-btn-primary", () => openReview());
    reviewBtn.id = "yt-review-btn";
    actions.append(
        reviewBtn,
        button("✧ AI flashcards", "ytn-btn", () => openFlashcardGenerator()),
        button("Progress", "ytn-btn", () => openProgress()),
        button("Library", "ytn-btn", () => openLibrary())
    );
    footer.appendChild(actions);
    panel.append(header, body, footer);
    document.body.appendChild(panel);
}

async function renderTab() {
    document.querySelectorAll(".ytn-tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.tab === activeTab)));
    const panel = document.getElementById("ytn-tab-panel");
    if (!panel) return;
    const data = await videoData();
    const focusedId = document.activeElement && panel.contains(document.activeElement) ? document.activeElement.id : null;
    panel.textContent = "";
    if (activeTab === "notes") panel.appendChild(renderNotesTab(data));
    else if (activeTab === "cards") panel.appendChild(renderCardsTab(data));
    else panel.appendChild(renderSummaryTab(data));
    if (focusedId) {
        const again = document.getElementById(focusedId);
        if (again) { again.focus(); if (again.setSelectionRange && again.value) again.setSelectionRange(again.value.length, again.value.length); }
    }
    updateDueCount(data);
}

// ---------- Notes tab ----------
function renderNotesTab(data) {
    const wrap = el("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";
    wrap.appendChild(renderComposer(data));

    const section = el("div");
    const head = el("div", "ytn-row");
    head.style.marginBottom = "8px";
    const search = el("input", "ytn-input");
    search.id = "ytn-search";
    search.placeholder = "Search notes";
    search.value = searchTerm;
    search.setAttribute("aria-label", "Search notes on this video");
    const sortBtn = button(sortMode === "timestamp" ? "By time" : "Newest", "ytn-btn ytn-btn-ghost", null, { title: "Change sort order" });
    head.append(search, sortBtn);
    section.appendChild(head);

    const topics = topicsFrom(data.videoNotes);
    if (data.videoNotes.length) {
        const row = el("div", "ytn-row");
        row.style.marginBottom = "8px";
        row.style.justifyContent = "space-between";
        if (topics.length) {
            const filter = el("select", "ytn-select ytn-select-sm");
            filter.setAttribute("aria-label", "Filter by topic");
            filter.appendChild(new Option("All topics", ""));
            topics.forEach(t => filter.appendChild(new Option(t, t)));
            if (!topics.includes(topicFilter)) topicFilter = "";
            filter.value = topicFilter;
            filter.addEventListener("change", () => { topicFilter = filter.value; draw(); });
            row.appendChild(filter);
        } else {
            topicFilter = "";
            row.appendChild(el("span", "ytn-hint", plural(data.videoNotes.length, "note")));
        }
        row.appendChild(button("Revise notes", "ytn-btn ytn-btn-ghost", () => openRevisionMode()));
        section.appendChild(row);
    }

    const list = el("div", "ytn-list");
    list.id = "yt-notes-list";
    section.appendChild(list);
    wrap.appendChild(section);

    const cardsByNote = new Map();
    data.videoCards.forEach(c => cardsByNote.set(c.noteId, (cardsByNote.get(c.noteId) || 0) + 1));

    function draw() {
        const term = search.value.trim().toLowerCase();
        let notes = data.videoNotes.filter(n =>
            (!topicFilter || n.topic === topicFilter) &&
            (!term || n.text.toLowerCase().includes(term) || (n.tag || "").includes(term) || (n.topic || "").toLowerCase().includes(term)));
        notes = notes.sort((a, b) => sortMode === "timestamp" ? a.seconds - b.seconds : b.createdAt - a.createdAt);
        list.textContent = "";
        if (notes.length === 0) {
            list.appendChild(el("div", "ytn-empty", data.videoNotes.length === 0
                ? "No notes yet. Pause at a moment worth remembering and write it in your own words ✿"
                : "Nothing matches that search ☁"));
            return;
        }
        notes.forEach(note => list.appendChild(noteItem(note, cardsByNote.get(note.id) || 0)));
    }
    search.addEventListener("input", () => { searchTerm = search.value; draw(); });
    sortBtn.addEventListener("click", () => {
        sortMode = sortMode === "timestamp" ? "created" : "timestamp";
        sortBtn.textContent = sortMode === "timestamp" ? "By time" : "Newest";
        draw();
    });
    draw();
    return wrap;
}

function topicInput(value, notes, label = "Topic") {
    const input = el("input", "ytn-input");
    input.placeholder = "Topic, e.g. Optics";
    input.value = value || "";
    input.maxLength = 60;
    input.setAttribute("aria-label", label);
    const listId = "ytn-topic-options";
    let dl = document.getElementById(listId);
    if (!dl) { dl = el("datalist"); dl.id = listId; document.body.appendChild(dl); }
    dl.textContent = "";
    topicsFrom(notes).forEach(t => dl.appendChild(new Option(t)));
    input.setAttribute("list", listId);
    return input;
}

function tagSelect(value) {
    const select = el("select", "ytn-select");
    select.setAttribute("aria-label", "Tag");
    TAGS.forEach(([v, label]) => select.appendChild(new Option(label, v)));
    select.value = value || "none";
    return select;
}

function renderComposer(data) {
    const composer = el("div");
    const timeLabel = el("label", "ytn-label", "a little note");
    timeLabel.setAttribute("for", "ytn-note-input");
    const input = textarea(draft.text, "what's worth remembering here?");
    input.id = "ytn-note-input";
    const updateTimeLabel = () => {
        timeLabel.textContent = Host.hasPlayer() ? `a little note at ${formatTime(Host.getCurrentTime())}` : "a little note";
    };
    input.addEventListener("focus", updateTimeLabel);
    input.addEventListener("input", updateTimeLabel);
    const meta = el("div", "ytn-row");
    meta.style.marginTop = "8px";
    const tag = tagSelect(draft.tag);
    tag.style.flex = "0 0 auto";
    const lastTopic = data.videoNotes.slice().sort((a, b) => b.createdAt - a.createdAt)[0];
    const topic = topicInput(draft.topic !== null ? draft.topic : (lastTopic ? lastTopic.topic : ""), data.notes);
    input.addEventListener("input", () => { draft.text = input.value; });
    tag.addEventListener("change", () => { draft.tag = tag.value; });
    topic.addEventListener("input", () => { draft.topic = topic.value; });
    topic.title = "Topic (kept from your last note on this video)";
    meta.append(topic, tag);
    const row = el("div", "ytn-row");
    row.style.marginTop = "8px";
    row.style.justifyContent = "space-between";
    const saveBtn = button("Save note", "ytn-btn ytn-btn-primary");
    let saving = false;
    async function handleSave() {
        const text = input.value.trim();
        if (!text || saving) return;
        if (!Host.isVideoPage() || !Host.hasPlayer()) { showToast("Open a video to save a note."); return; }
        saving = true;
        saveBtn.disabled = true;
        try {
            const seconds = Host.getCurrentTime();
            const saved = await store.addNoteWithXp({ videoId: Host.getVideoId(), videoTitle: Host.getVideoTitle(), timestamp: formatTime(seconds), seconds, text, tag: tag.value, topic: topic.value });
            input.value = "";
            tag.value = "none";
            draft.text = "";
            draft.tag = "none";
            await renderTab();
            document.getElementById("ytn-note-input")?.focus();
            showXp(saved);
        } catch (e) {
            showToast(e.message);
        } finally {
            saving = false;
            saveBtn.disabled = false;
        }
    }
    saveBtn.addEventListener("click", handleSave);
    [input, topic].forEach(field => field.addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSave(); }));
    row.append(el("div", "ytn-hint", "Ctrl/Cmd + Enter to save"), saveBtn);
    composer.append(timeLabel, input, meta, row);
    return composer;
}

function noteItem(note, cardCount) {
    const item = el("div", "ytn-note");
    const time = button(note.timestamp, "ytn-time", () => Host.seekTo(note.seconds), { "aria-label": `Jump to ${note.timestamp}` });
    const main = el("div", "ytn-note-main");
    main.appendChild(el("div", null, note.text));
    if (note.tag && note.tag !== "none") main.appendChild(el("span", `ytn-tag ytn-tag-${note.tag}`, note.tag));
    if (note.topic) main.appendChild(el("span", "ytn-chip ytn-chip-topic", note.topic));
    if (cardCount) main.appendChild(el("span", "ytn-chip", plural(cardCount, "card")));
    const actions = el("div", "ytn-note-actions");
    actions.append(
        button("Edit", "ytn-mini", () => openNoteEditor(note), { "aria-label": `Edit note at ${note.timestamp}` }),
        button("+ Card", "ytn-mini", () => openCardEditor({ note }), { "aria-label": `Make a flashcard from the note at ${note.timestamp}` }),
        button("Delete", "ytn-mini", () => deleteNoteFlow(note, cardCount), { "aria-label": `Delete note at ${note.timestamp}` })
    );
    item.append(time, main, actions);
    return item;
}

async function openNoteEditor(note) {
    const { notes } = await getData();
    const m = createModal(`Edit note at ${note.timestamp}`);
    const text = textarea(note.text, "", "Note text");
    const tag = tagSelect(note.tag);
    const topic = topicInput(note.topic, notes);
    const row = el("div", "ytn-row");
    row.append(tag);
    m.body.append(el("div", "ytn-field-label", "Note"), text, el("div", "ytn-field-label", "Topic"), topic, el("div", "ytn-field-label", "Tag"), row,
        el("div", "ytn-hint", "Changing the topic also moves this note's flashcards to that topic."));
    const foot = m.footer();
    foot.append(button("Cancel", "ytn-btn ytn-btn-ghost", m.close), button("Save changes", "ytn-btn ytn-btn-primary", async () => {
        try {
            await store.updateNote(note.id, { text: text.value, tag: tag.value, topic: topic.value });
            m.close();
            renderTab();
            showToast("Note updated ✿");
        } catch (e) { showToast(e.message); }
    }));
}

async function deleteNoteFlow(note, cardCount) {
    const msg = cardCount
        ? `Delete this note and the ${plural(cardCount, "flashcard")} made from it? This can't be undone.`
        : "Delete this note? This can't be undone.";
    if (!(await confirmDialog("Delete note", msg))) return;
    const { removedCards } = await store.deleteNote(note.id);
    renderTab();
    showToast(removedCards ? `Note and ${plural(removedCards, "flashcard")} deleted` : "Note deleted");
}

// ---------- Cards tab ----------
function cardChips(card, now) {
    const wrap = el("div");
    const state = SRS.state(card, now);
    const stateLabel = { new: "new", due: "due", learning: `box ${card.box || 1} · next ${formatDate(card.nextReview)}`, mastered: "mastered" }[state];
    wrap.appendChild(el("span", `ytn-chip ytn-chip-${state}`, stateLabel));
    if (card.lastResult === "again") wrap.appendChild(el("span", "ytn-chip ytn-chip-struggling", "missed last time"));
    wrap.appendChild(el("span", `ytn-chip ytn-chip-${card.source || "manual"}`, SOURCE_LABELS[card.source] || "yours"));
    if (card.topic) wrap.appendChild(el("span", "ytn-chip ytn-chip-topic", card.topic));
    return wrap;
}

function renderCardsTab(data) {
    const wrap = el("div");
    const now = Date.now();
    const head = el("div", "ytn-section-head");
    head.appendChild(el("div", "ytn-label", plural(data.videoCards.length, "flashcard") + " on this video"));
    if (data.videoCards.length > 1) head.appendChild(button("Find duplicates", "ytn-btn ytn-btn-ghost", () => openDuplicateFinder(data.videoCards)));
    wrap.appendChild(head);
    const list = el("div", "ytn-list");
    if (data.videoCards.length === 0) {
        list.appendChild(el("div", "ytn-empty", "No flashcards yet. Use “+ Card” on a note, or ✧ AI flashcards to draft some from your notes."));
    }
    const order = { due: 0, new: 1, learning: 2, mastered: 3 };
    data.videoCards
        .slice()
        .sort((a, b) => order[SRS.state(a, now)] - order[SRS.state(b, now)] || a.createdAt - b.createdAt)
        .forEach(card => list.appendChild(cardItem(card, now, data)));
    wrap.appendChild(list);
    return wrap;
}

function cardItem(card, now, data) {
    const item = el("div", "ytn-card-item");
    item.appendChild(el("div", "ytn-q", card.question));
    item.appendChild(el("div", "ytn-a", card.answer));
    item.appendChild(cardChips(card, now));
    const actions = el("div", "ytn-note-actions");
    const note = data.notes.find(n => n.id === card.noteId);
    if (note) actions.appendChild(button(`▸ ${note.timestamp}`, "ytn-mini", () => jumpToNote(note), { "aria-label": `Go to the note at ${note.timestamp}` }));
    actions.append(
        button("Edit", "ytn-mini", () => openCardEditor({ card }), { "aria-label": "Edit flashcard" }),
        button("Delete", "ytn-mini", async () => {
            if (!(await confirmDialog("Delete flashcard", `Delete “${card.question}”? Its review history stays in your stats.`))) return;
            await store.deleteCard(card.id);
            renderTab();
            showToast("Flashcard deleted");
        }, { "aria-label": "Delete flashcard" })
    );
    item.appendChild(actions);
    return item;
}

function jumpToNote(note) {
    if (note.videoId === Host.getVideoId()) Host.seekTo(note.seconds);
    else Host.openVideoAt(note.videoId, note.seconds);
}

// One editor for new and existing cards.
async function openCardEditor({ note, card }) {
    const editing = Boolean(card);
    const m = createModal(editing ? "Edit flashcard" : "Create flashcard");
    if (note) m.body.appendChild(el("div", "ytn-quote", `From your note at ${note.timestamp}: “${note.text}”`));
    const q = textarea(editing ? card.question : "", "e.g. Why don't action and reaction forces cancel?", "Question");
    const a = textarea(editing ? card.answer : (note ? note.text : ""), "", "Answer");
    m.body.append(el("div", "ytn-field-label", "Question"), q, el("div", "ytn-field-label", "Answer"), a);
    if (editing && card.reviews) m.body.appendChild(el("div", "ytn-hint", "Editing keeps this card's place in the review schedule."));
    const foot = m.footer();
    foot.append(button("Cancel", "ytn-btn ytn-btn-ghost", m.close), button(editing ? "Save changes" : "Save flashcard", "ytn-btn ytn-btn-primary", async () => {
        try {
            if (editing) {
                await store.updateCard(card.id, { question: q.value, answer: a.value });
            } else {
                const { flashcards } = await getData();
                const dup = Sim.findDuplicates([q.value], flashcards.filter(c => c.videoId === note.videoId).map(c => c.question))[0];
                if (dup && dup.duplicate && !(await confirmDialog("Similar card exists", `This looks like an existing card (${Math.round(dup.score * 100)}% word match): “${dup.matchText}”. Save it anyway?`, "Save anyway"))) return;
                const { skipped } = await store.addCards([{ videoId: note.videoId, videoTitle: note.videoTitle, noteId: note.id, topic: note.topic, question: q.value, answer: a.value, source: "manual" }], { requireNotes: true });
                if (skipped) throw new Error("That note was deleted (maybe in another tab), so the card wasn't saved.");
            }
            m.close();
            renderTab();
            showToast(editing ? "Flashcard updated ✧" : "Flashcard saved ✧");
        } catch (e) { showToast(e.message); }
    }));
    q.focus();
}

// ---------- Duplicate finder (TF-IDF + cosine) ----------
function openDuplicateFinder(cards) {
    const m = createModal("Possible duplicate flashcards", { wide: true });
    function draw(list) {
        m.body.textContent = "";
        const pairs = Sim.duplicatePairs(list.map(c => c.question));
        m.body.appendChild(el("div", "ytn-hint", `Compares question wording (TF-IDF word weights and cosine similarity). Pairs at ${Math.round(Sim.DEFAULT_THRESHOLD * 100)}% or higher are shown. Wording can match while the meaning differs, so you decide.`));
        if (pairs.length === 0) { m.body.appendChild(el("div", "ytn-empty", "No likely duplicates on this video ✿")); return; }
        pairs.forEach(({ i, j, score }) => {
            const a = list[i], b = list[j];
            const box = el("div", "ytn-card-item");
            box.appendChild(el("div", "ytn-hint", `${Math.round(score * 100)}% word match`));
            [a, b].forEach((c, k) => {
                const part = el("div");
                part.style.marginTop = "6px";
                part.appendChild(el("div", "ytn-q", `${k === 0 ? "A" : "B"}. ${c.question}`));
                part.appendChild(el("div", "ytn-a", c.answer));
                box.appendChild(part);
            });
            const actions = el("div", "ytn-row");
            actions.style.marginTop = "8px";
            actions.style.flexWrap = "wrap";
            const after = async (msg) => {
                const { flashcards } = await getData();
                const next = flashcards.filter(c => c.videoId === a.videoId);
                draw(next);
                renderTab();
                showToast(msg);
            };
            actions.append(
                button("Keep both", "ytn-btn ytn-btn-ghost", () => { box.remove(); }),
                button("Delete B", "ytn-btn", async () => { await store.deleteCard(b.id); after("Card B deleted"); }),
                button("Merge into A", "ytn-btn ytn-btn-primary", async () => {
                    await store.mergeCards(a.id, b.id, { question: a.question, answer: a.answer === b.answer ? a.answer : `${a.answer} / ${b.answer}` });
                    after("Merged. You can edit the merged answer in the Cards tab.");
                })
            );
            box.appendChild(actions);
            m.body.appendChild(box);
        });
    }
    draw(cards);
}

// ---------- Summary tab ----------
function renderSummaryTab(data) {
    const wrap = el("div");
    const s = data.summary;
    if (!s) {
        wrap.appendChild(el("div", "ytn-empty", "No summary yet. Mochi can draft a short summary, key concepts, revision questions and gaps to review, using only your notes on this video."));
        const b = button("✧ Summarise my notes", "ytn-btn ytn-btn-primary", () => runSummary());
        b.style.marginTop = "10px";
        b.disabled = data.videoNotes.length === 0;
        wrap.appendChild(b);
        return wrap;
    }
    const block = el("div", "ytn-ai-block");
    block.setAttribute("aria-label", "AI-generated summary");
    const sourceText = s.source === "sample" ? "Sample summary (demo)" : `AI-generated · ${PROVIDER_NAMES[s.provider] || s.provider}${s.model ? ` (${s.model})` : ""}`;
    block.appendChild(el("div", "ytn-ai-tag", `✧ ${sourceText}`));
    block.appendChild(el("div", "ytn-hint", `From ${plural(s.noteCount, "note")} on ${formatDate(s.generatedAt)}${s.editedAt ? " · edited by you" : ""}. Check it against your notes.`));
    const latestNote = Math.max(0, ...data.videoNotes.map(n => n.updatedAt || n.createdAt));
    if (latestNote > s.generatedAt || data.videoNotes.length !== s.noteCount) {
        block.appendChild(el("div", "ytn-info", "Your notes changed after this summary was made."));
    }
    const p = el("p", null, s.summary.text);
    p.style.margin = "8px 0 0";
    block.appendChild(p);
    const sections = [["keyConcepts", "Key concepts"], ["revisionQuestions", "Questions to revise"], ["reviewTopics", "Needs more review"]];
    sections.forEach(([key, label]) => {
        if (!s[key] || s[key].length === 0) return;
        block.appendChild(el("h4", null, label));
        const ul = el("ul");
        s[key].forEach(item => ul.appendChild(el("li", null, item.text)));
        block.appendChild(ul);
    });
    wrap.appendChild(block);
    const row = el("div", "ytn-row");
    row.style.marginTop = "10px";
    row.style.flexWrap = "wrap";
    row.append(
        button("Edit", "ytn-btn", () => openSummaryEditor(s)),
        button("Regenerate", "ytn-btn", async () => {
            if (s.editedAt && !(await confirmDialog("Replace summary", "Regenerating replaces your edited summary. Continue?", "Regenerate"))) return;
            runSummary();
        }),
        button("Delete", "ytn-btn ytn-btn-ghost", async () => {
            if (!(await confirmDialog("Delete summary", "Delete this summary? Your notes stay as they are."))) return;
            await store.deleteSummary(Host.getVideoId());
            renderTab();
        })
    );
    wrap.appendChild(row);
    return wrap;
}

function openSummaryEditor(s) {
    const m = createModal("Edit summary", { wide: true });
    m.body.appendChild(el("div", "ytn-hint", "One item per line. Your edits replace the AI text; the summary stays labelled as AI-generated and edited by you."));
    const summary = textarea(s.summary.text, "", "Summary");
    const fields = { keyConcepts: "Key concepts", revisionQuestions: "Questions to revise", reviewTopics: "Needs more review" };
    const inputs = {};
    m.body.append(el("div", "ytn-field-label", "Summary"), summary);
    Object.entries(fields).forEach(([key, label]) => {
        inputs[key] = textarea((s[key] || []).map(i => i.text).join("\n"), "", label);
        m.body.append(el("div", "ytn-field-label", label), inputs[key]);
    });
    m.footer().append(button("Cancel", "ytn-btn ytn-btn-ghost", m.close), button("Save", "ytn-btn ytn-btn-primary", async () => {
        if (!summary.value.trim()) { showToast("The summary can't be empty."); return; }
        const lines = (key) => inputs[key].value.split("\n").map(t => t.trim()).filter(Boolean).map(text => {
            const old = (s[key] || []).find(i => i.text === text);
            return { text, noteIds: old ? old.noteIds : [] };
        });
        await store.saveSummary(Host.getVideoId(), {
            ...s, summary: { ...s.summary, text: summary.value.trim() },
            keyConcepts: lines("keyConcepts"), revisionQuestions: lines("revisionQuestions"), reviewTopics: lines("reviewTopics"),
            editedAt: Date.now()
        });
        m.close();
        renderTab();
    }));
}

// ---------- AI requests: consent, loading, errors ----------
// Asks the background worker for a reply. Before anything is sent, the student must have
// agreed (once per provider) to send note text and the video title to that provider.
async function ensureConsent() {
    if (IS_DEMO) return { ok: true };
    const settings = await ext.storage.local.get(["geminiApiKey", "openaiApiKey", "providerMode", "aiConsent"]);
    const keyed = ["gemini", "openai"].filter(p => settings[`${p}ApiKey`]);
    const mode = settings.providerMode || "auto-gemini";
    const wanted = mode === "gemini" || mode === "openai" ? keyed.filter(p => p === mode) : keyed;
    if (wanted.length === 0) return { ok: false, code: "no-key" };
    const consent = settings.aiConsent && settings.aiConsent.version === CONSENT_VERSION ? settings.aiConsent : { version: CONSENT_VERSION, providers: {} };
    const missing = wanted.filter(p => !consent.providers[p]);
    if (missing.length === 0) return { ok: true };
    const agreed = await new Promise(resolve => {
        const m = createModal("Before Mochi sends your notes");
        m.body.appendChild(el("div", null, `To write suggestions, Mochi sends the following to ${missing.map(p => PROVIDER_NAMES[p]).join(" and ")} using your own API key:`));
        const ul = el("ul");
        ["The text, timestamp and index of the notes you're asking about (up to 30 notes)", "The video title"].forEach(t => ul.appendChild(el("li", null, t)));
        m.body.appendChild(ul);
        m.body.appendChild(el("div", null, "Nothing else: not the video, not notes from other videos, not your browsing. Your notes and flashcards are stored only in this browser."));
        m.body.appendChild(el("div", "ytn-hint", "The provider handles the request under its own API terms and data policy. You can withdraw this in the Mochi popup at any time."));
        const check = el("label", "ytn-check");
        const box = el("input");
        box.type = "checkbox";
        check.append(box, el("span", null, "I understand and agree"));
        m.body.appendChild(check);
        const foot = m.footer();
        const go = button("Agree and continue", "ytn-btn ytn-btn-primary");
        go.disabled = true;
        box.addEventListener("change", () => { go.disabled = !box.checked; });
        let done = false;
        go.addEventListener("click", () => { done = true; m.close(); resolve(true); });
        foot.append(button("Not now", "ytn-btn ytn-btn-ghost", () => { done = true; m.close(); resolve(false); }), go);
        m.onClose(() => { if (!done) resolve(false); });
    });
    if (!agreed) return { ok: false, code: "declined" };
    const now = Date.now();
    missing.forEach(p => { consent.providers[p] = now; });
    await ext.storage.local.set({ aiConsent: consent });
    return { ok: true };
}

async function requestAi(task, notes, videoTitle) {
    try {
        return await ext.runtime.sendMessage({
            type: "AI_GENERATE", task, videoTitle,
            notes: notes.map(n => ({ id: n.id, timestamp: n.timestamp, text: n.text, topic: n.topic, tag: n.tag }))
        });
    } catch (e) {
        return { ok: false, error: "The extension was reloaded. Refresh this tab and try again.", code: "reload" };
    }
}

function loadingRow(message, steps, { cancelNote = false } = {}) {
    const row = el("div", "ytn-row");
    row.setAttribute("role", "status");
    const spinner = el("div", "ytn-spinner");
    const status = el("div", "ytn-status", message);
    row.append(spinner, status);
    const timers = (steps || []).map(([ms, text]) => setTimeout(() => { status.textContent = text; }, ms));
    const wrap = el("div");
    wrap.appendChild(row);
    if (cancelNote) {
        const note = el("div", "ytn-hint", "Cancel discards the result. A request already sent to the AI provider may still finish on its side and count toward your quota.");
        note.style.marginTop = "8px";
        wrap.appendChild(note);
    }
    return { row: wrap, stop: () => { timers.forEach(clearTimeout); wrap.remove(); } };
}

const SLOW_STEPS = [
    [6000, "Still writing… busy servers get one automatic retry"],
    [18000, "Almost there… trying another model if needed"],
    [35000, "This is taking longer than usual. You can cancel and use quick cards instead ☾"]
];

// ---------- AI flashcards ----------
async function openFlashcardGenerator() {
    const data = await videoData();
    const withCard = new Set(data.videoCards.map(c => c.noteId));
    const pending = data.videoNotes.filter(n => !withCard.has(n.id)).sort((a, b) => a.seconds - b.seconds);
    if (pending.length === 0) {
        showToast(data.videoNotes.length === 0 ? "Write a few notes on this video first." : "Every note on this video already has a flashcard.");
        return;
    }
    // Everything is tied to the video this started on, even if the student moves to another video
    // while the AI is writing: cards are only ever saved against these notes and this video.
    const origin = { videoId: Host.getVideoId(), videoTitle: Host.getVideoTitle(), noteIds: pending.map(n => n.id) };
    const m = createModal("✧ Flashcards from your notes", { wide: true });
    const existingQuestions = data.flashcards.map(c => c.question);
    const check = AIlib.checkNotesSufficient(pending);

    function showMessage(text, { error = false, retry = false } = {}) {
        m.body.textContent = "";
        const msg = el("div", `ytn-status${error ? " ytn-status-error" : ""}`, text);
        msg.setAttribute("role", error ? "alert" : "status");
        m.body.appendChild(msg);
        const foot = m.footer();
        const quick = Quick.quickCardsFromNotes(pending);
        foot.appendChild(button("Close", "ytn-btn ytn-btn-ghost", m.close));
        if (retry) foot.appendChild(button("Try again", "ytn-btn", () => generate()));
        if (quick.length) foot.appendChild(button("Make quick cards (no AI)", "ytn-btn ytn-btn-primary", () => showQuick()));
    }

    function showQuick() {
        const quick = Quick.quickCardsFromNotes(pending);
        const flagged = quick.map((c, i) => ({ ...c, duplicate: dupInfo(c.question, existingQuestions, quick.slice(0, i).map(x => x.question)) }));
        showSuggestions(flagged, { source: "quick", label: `${plural(quick.length, "quick card")} made by simple rules on your computer (no AI). Edit or untick any you don't want.` });
    }

    async function generate() {
        if (!check.ok) { showMessage(check.reason); return; }
        const consent = await ensureConsent();
        if (m.isClosed()) return;
        if (!consent.ok) {
            showMessage(consent.code === "no-key"
                ? "No AI key is set up. Add a free Gemini key (or an OpenAI key) in the Mochi popup, or make quick cards without AI."
                : "Nothing was sent. You can make quick cards without AI instead.");
            return;
        }
        m.body.textContent = "";
        m.clearFooter();
        const loading = loadingRow(`Reading your ${plural(Math.min(pending.length, AIlib.LIMITS.maxNotes), "note")} and drafting questions…`, SLOW_STEPS, { cancelNote: true });
        m.body.appendChild(loading.row);
        const cancelFoot = m.footer();
        cancelFoot.appendChild(button("Cancel", "ytn-btn ytn-btn-ghost", m.close));
        const response = await requestAi("flashcards", pending, origin.videoTitle);
        loading.stop();
        if (m.isClosed()) return; // cancelled: the late reply is ignored
        if (!response || !response.ok) {
            const code = response && response.code;
            showMessage((response && response.error) || "Something went wrong.", { error: true, retry: code === "provider" || code === "reload" || code === "error" });
            return;
        }
        let parsed;
        const sent = pending.filter(n => response.noteIds.includes(n.id) && origin.noteIds.includes(n.id));
        try {
            parsed = AIlib.parseFlashcards(response.text, sent, { existingQuestions });
        } catch (e) {
            showMessage(e.message, { error: true, retry: true });
            return;
        }
        if (parsed.cards.length === 0) {
            showMessage(parsed.insufficient
                ? `The AI said your notes don't have enough detail for fair questions${parsed.reason ? `: ${parsed.reason}` : "."} Add a bit more to your notes and try again.`
                : "The AI didn't return any usable questions for these notes.", { retry: !parsed.insufficient });
            return;
        }
        const who = response.demo ? "Demo: sample suggestions written in advance for these sample notes, not live AI." : `Drafted by ${PROVIDER_NAMES[response.provider]}${response.model ? ` (${response.model})` : ""}. Nothing is saved until you approve it.`;
        const notes = [who];
        if (Host.getVideoId() !== origin.videoId) notes.push(`These are for “${origin.videoTitle}”, where you started.`);
        if (parsed.rejected.length) notes.push(`${plural(parsed.rejected.length, "suggestion")} failed Mochi's checks and ${parsed.rejected.length === 1 ? "was" : "were"} dropped.`);
        if (response.truncated) notes.push(`Only the first ${AIlib.LIMITS.maxNotes} notes were sent; run it again for the rest.`);
        showSuggestions(parsed.cards, { source: response.demo ? "sample" : "ai", label: notes.join(" "), onRetry: generate });
    }

    function showSuggestions(cards, { source, label, onRetry }) {
        m.body.textContent = "";
        m.body.appendChild(el("div", source === "ai" ? "ytn-banner" : "ytn-banner ytn-banner-demo", label));
        const rows = cards.map(card => {
            const row = el("div", "ytn-suggestion");
            const top = el("div", "ytn-suggestion-top");
            const keep = el("input");
            keep.type = "checkbox";
            keep.setAttribute("aria-label", "Keep this card");
            const fields = el("div");
            fields.style.flex = "1";
            const q = textarea(card.question, "", "Question");
            const a = textarea(card.answer, "", "Answer");
            fields.append(el("div", "ytn-field-label", "Question"), q, el("div", "ytn-field-label", "Answer"), a);
            top.append(keep, fields);
            row.appendChild(top);
            const note = pending.find(n => n.id === card.noteId);
            if (note) row.appendChild(el("div", "ytn-quote", `Your note at ${note.timestamp}: “${note.text}”`));
            let action = "new";
            if (card.grounding && card.grounding.flagged) {
                const words = card.grounding.unsupportedTerms.slice(0, 6).join(", ");
                row.appendChild(el("div", "ytn-warn", card.grounding.supportFound
                    ? `⚠ Check this: most of the answer's key words aren't in your note${words ? ` (${words})` : ""}. It may add facts you didn't write.`
                    : "⚠ Check this: the quote the AI gave as its source isn't in your note."));
            }
            if (card.duplicate) {
                const d = card.duplicate;
                const info = el("div", "ytn-info", `≈ ${Math.round(d.score * 100)}% word match with ${d.matchSource === "existing" ? "an existing card" : "another suggestion"}: “${d.matchText}”`);
                row.appendChild(info);
                if (d.matchSource === "existing") {
                    const choose = el("select", "ytn-select ytn-select-sm");
                    choose.setAttribute("aria-label", "What to do with this similar card");
                    [["skip", "Don't add (skip)"], ["new", "Keep both"], ["merge", "Replace the existing card's text"]].forEach(([v, t]) => choose.appendChild(new Option(t, v)));
                    choose.value = "skip";
                    action = "skip";
                    choose.addEventListener("change", () => { action = choose.value; keep.checked = action !== "skip"; sync(); });
                    info.appendChild(el("div")).appendChild(choose);
                } else {
                    action = "skip";
                }
            }
            keep.checked = action !== "skip";
            keep.addEventListener("change", () => { if (keep.checked && action === "skip") action = "new"; if (!keep.checked) action = "skip"; sync(); });
            const sync = () => { row.classList.toggle("ytn-off", !keep.checked); updateSave(); };
            m.body.appendChild(row);
            return { card, row, keep, q, a, get action() { return action; }, sync };
        });
        const foot = m.footer();
        const save = button("Save", "ytn-btn ytn-btn-primary");
        const updateSave = () => {
            const n = rows.filter(r => r.keep.checked).length;
            save.textContent = `Save ${plural(n, "card")}`;
            save.disabled = n === 0;
        };
        foot.append(button("Cancel", "ytn-btn ytn-btn-ghost", m.close));
        if (onRetry) {
            const again = button("Regenerate", "ytn-btn", async () => {
                if (rows.some(r => r.keep.checked) && !(await confirmDialog("Regenerate", "This replaces the current suggestions, including any edits. Continue?", "Regenerate"))) return;
                onRetry();
            });
            foot.appendChild(again);
        }
        foot.appendChild(save);
        rows.forEach(r => r.sync());
        let saving = false;
        save.addEventListener("click", async () => {
            if (saving) return;
            const chosen = rows.filter(r => r.keep.checked);
            const empty = chosen.find(r => !r.q.value.trim() || !r.a.value.trim());
            if (empty) { showToast("Every kept card needs a question and an answer."); empty.q.focus(); return; }
            saving = true;
            save.disabled = true;
            try {
                const { flashcards } = await getData();
                const newCards = [];
                for (const r of chosen) {
                    const note = pending.find(n => n.id === r.card.noteId);
                    const edited = r.q.value.trim() !== r.card.question || r.a.value.trim() !== r.card.answer;
                    if (r.action === "merge") {
                        const target = flashcards.find(c => c.question === r.card.duplicate.matchText);
                        if (target) { await store.updateCard(target.id, { question: r.q.value, answer: r.a.value }); continue; }
                    }
                    newCards.push({
                        videoId: origin.videoId, videoTitle: origin.videoTitle, noteId: r.card.noteId,
                        topic: note ? note.topic : r.card.topic, question: r.q.value, answer: r.a.value, source,
                        editedBeforeSave: edited
                    });
                }
                const { skipped } = newCards.length ? await store.addCards(newCards, { requireNotes: true }) : { skipped: 0 };
                m.close();
                renderTab();
                showToast(skipped
                    ? `Saved ${plural(chosen.length - skipped, "card")}. ${plural(skipped, "card")} skipped: ${skipped === 1 ? "its note was" : "their notes were"} deleted meanwhile.`
                    : `Saved ${plural(chosen.length, "card")} ✧`);
            } catch (e) {
                showToast(e.message);
                saving = false;
                save.disabled = false;
            }
        });
    }

    generate();
}

function dupInfo(question, existing, batch) {
    const res = Sim.findDuplicates([...batch, question], existing).at(-1);
    return res && res.duplicate ? { score: res.score, matchText: res.matchText, matchSource: res.matchSource } : null;
}

// ---------- AI summary ----------
async function runSummary() {
    const data = await videoData();
    const notes = data.videoNotes.slice().sort((a, b) => a.seconds - b.seconds);
    // The summary belongs to the video it started on, even if the student moves on meanwhile.
    const origin = { videoId: Host.getVideoId(), videoTitle: Host.getVideoTitle() };
    const stillHere = () => Host.getVideoId() === origin.videoId;
    const panel = document.getElementById("ytn-tab-panel");
    const check = AIlib.checkNotesSufficient(notes);
    if (!check.ok) { showToast(check.reason); return; }
    const consent = await ensureConsent();
    if (!consent.ok) {
        showToast(consent.code === "no-key" ? "Add a Gemini or OpenAI key in the Mochi popup to make summaries." : "Nothing was sent.");
        return;
    }
    panel.textContent = "";
    const loading = loadingRow("Summarising your notes…", SLOW_STEPS);
    panel.appendChild(loading.row);
    const response = await requestAi("summary", notes, origin.videoTitle);
    loading.stop();
    const fail = (msg) => {
        if (activeTab !== "summary" || !stillHere()) { showToast(stillHere() ? msg : `Summary for “${origin.videoTitle}” failed: ${msg}`); return; }
        panel.textContent = "";
        const e = el("div", "ytn-status ytn-status-error", msg);
        e.setAttribute("role", "alert");
        panel.append(e, button("Try again", "ytn-btn", () => runSummary()));
    };
    if (!response || !response.ok) { fail((response && response.error) || "Something went wrong."); return; }
    let parsed;
    const sent = notes.filter(n => response.noteIds.includes(n.id));
    try { parsed = AIlib.parseSummary(response.text, sent); } catch (e) { fail(e.message); return; }
    if (parsed.insufficient) { fail(`The AI said your notes are too thin for a fair summary${parsed.reason ? `: ${parsed.reason}` : "."}`); return; }
    await store.saveSummary(origin.videoId, {
        ...parsed, source: response.demo ? "sample" : "ai", provider: response.provider, model: response.model,
        generatedAt: Date.now(), editedAt: null, noteCount: notes.length
    });
    if (stillHere()) {
        if (activeTab === "summary") renderTab();
        showToast("Summary ready ✧");
    } else {
        showToast(`Summary ready for “${origin.videoTitle}” ✧`);
    }
}

// ---------- Review (spaced repetition) ----------
async function openReview() {
    const { flashcards, notes } = await getData();
    const now = Date.now();
    const videoId = Host.getVideoId();
    const dueHere = SRS.dueQueue(flashcards.filter(c => c.videoId === videoId), now);
    const dueAll = SRS.dueQueue(flashcards, now);
    if (flashcards.length === 0) { showToast("No flashcards yet. Make some from your notes first."); return; }

    const m = createModal("Review flashcards", { wide: true });
    // Choose what to review.
    function chooseScope() {
        m.body.textContent = "";
        const foot = m.footer();
        if (dueAll.length === 0) {
            const nextDue = Math.min(...flashcards.map(c => c.nextReview || 0));
            m.body.appendChild(el("div", "ytn-done")).append(el("b", null, "All caught up ☾"), el("div", null, `Nothing is due. The next card is due on ${formatDate(nextDue)}.`));
            m.body.appendChild(el("div", "ytn-hint", "You can still practise this video's cards. Practice doesn't change when cards come back and doesn't earn XP, so your schedule stays honest."));
            const here = flashcards.filter(c => c.videoId === videoId);
            foot.append(button("Close", "ytn-btn ytn-btn-ghost", m.close));
            if (here.length) foot.appendChild(button(`Practise ${plural(here.length, "card")}`, "ytn-btn ytn-btn-primary", () => run(here, "practice")));
            return;
        }
        m.body.appendChild(el("div", null, "Which cards would you like to review?"));
        foot.append(button("Cancel", "ytn-btn ytn-btn-ghost", m.close));
        if (dueHere.length) foot.appendChild(button(`This video (${dueHere.length} due)`, dueHere.length === dueAll.length ? "ytn-btn ytn-btn-primary" : "ytn-btn", () => run(dueHere, "due")));
        if (dueAll.length > dueHere.length) foot.appendChild(button(`All videos (${dueAll.length} due)`, "ytn-btn ytn-btn-primary", () => run(dueAll, "due")));
    }

    function run(queue, mode) {
        let index = 0;
        let showingAnswer = false;
        let busy = false;
        const results = { good: 0, again: 0 };
        m.body.textContent = "";
        const progress = el("div", "ytn-progress");
        progress.setAttribute("role", "progressbar");
        progress.setAttribute("aria-valuemin", "0");
        progress.setAttribute("aria-valuemax", String(queue.length));
        const fill = el("div");
        progress.appendChild(fill);
        const meta = el("div", "ytn-meta");
        const metaLeft = el("span");
        const metaRight = el("span");
        meta.append(metaLeft, metaRight);
        const card = el("div", "ytn-card");
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-live", "polite");
        const side = el("div", "ytn-card-side");
        const text = el("div", "ytn-card-text");
        const source = el("div", "ytn-hint");
        card.append(side, text, source);
        const hint = el("div", "ytn-hint", mode === "due"
            ? "Space to show the answer · 1 = Again · 2 = Got it. Be honest: Again brings the card back tomorrow."
            : "Practice mode: grading here doesn't change the schedule or earn XP.");
        m.body.append(progress, meta, card, hint);
        const foot = m.footer();
        foot.style.justifyContent = "space-between";
        const jump = button("Go to note", "ytn-btn ytn-btn-ghost");
        const grades = el("div", "ytn-row");
        const again = button("Again", "ytn-btn ytn-btn-again", null, { title: "Didn't know it: back to box 1" });
        const good = button("Got it", "ytn-btn ytn-btn-good", null, { title: "Knew it: up one box" });
        const show = button("Show answer", "ytn-btn ytn-btn-primary");
        grades.append(show, again, good);
        foot.append(jump, grades);

        function render() {
            const c = queue[index];
            showingAnswer = false;
            side.textContent = "Question";
            text.textContent = c.question;
            const note = notes.find(n => n.id === c.noteId);
            source.textContent = c.videoId !== videoId ? `From “${c.videoTitle || "another video"}”` : "";
            jump.hidden = !note;
            jump.textContent = note ? `▸ Note at ${note.timestamp}` : "";
            jump.onclick = note ? () => jumpToNote(note) : null;
            metaLeft.textContent = `${mode === "due" ? "Due" : "Practice"} · ${index + 1} of ${queue.length}`;
            metaRight.textContent = `Box ${c.box || 1} of ${SRS.MAX_BOX}`;
            fill.style.width = `${(index / queue.length) * 100}%`;
            progress.setAttribute("aria-valuenow", String(index));
            show.hidden = false;
            again.hidden = true;
            good.hidden = true;
        }

        function flip() {
            if (busy) return;
            const c = queue[index];
            showingAnswer = !showingAnswer;
            card.classList.remove("ytn-flip");
            void card.offsetWidth;
            card.classList.add("ytn-flip");
            side.textContent = showingAnswer ? "Answer" : "Question";
            text.textContent = showingAnswer ? c.answer : c.question;
            // Grading only after seeing the answer, so a quick double press can't grade blind.
            show.hidden = showingAnswer;
            again.hidden = !showingAnswer;
            good.hidden = !showingAnswer;
            if (showingAnswer) good.focus();
        }

        async function gradeCard(correct) {
            if (busy || !showingAnswer) return;
            busy = true;
            const c = queue[index];
            try {
                // The store grades the card as it is saved now, so a card already reviewed in
                // another tab isn't scheduled or rewarded twice.
                const graded = await store.gradeCard(c.id, correct, mode);
                results[correct ? "good" : "again"] += 1;
                if (mode === "due" && !graded.logEntry.due) showToast("You already reviewed this card in another tab, so it counts as practice.");
                showXp(graded);
            } catch (e) {
                showToast(e.message || "Couldn't save that review. Try again.");
                busy = false;
                return;
            }
            index += 1;
            busy = false;
            if (index >= queue.length) finish();
            else render();
        }

        function finish() {
            window.removeEventListener("keydown", onKey, true);
            m.body.textContent = "";
            const done = el("div", "ytn-done");
            done.append(el("b", null, mode === "due" ? "Session done ✿" : "Practice done ✿"),
                el("div", null, `${plural(queue.length, "card")} · knew ${results.good} · again ${results.again}`));
            m.body.appendChild(done);
            if (mode === "due" && results.again) m.body.appendChild(el("div", "ytn-hint", "Cards you marked Again come back tomorrow."));
            const f = m.footer();
            f.style.justifyContent = "flex-end";
            f.appendChild(button("Close", "ytn-btn ytn-btn-primary", m.close));
        }

        card.addEventListener("click", flip);
        card.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); flip(); } });
        show.addEventListener("click", flip);
        again.addEventListener("click", () => gradeCard(false));
        good.addEventListener("click", () => gradeCard(true));
        function onKey(e) {
            if (e.target && e.target.tagName === "TEXTAREA") return;
            const handlers = { " ": flip, "1": () => gradeCard(false), "2": () => gradeCard(true) };
            if (handlers[e.key]) { e.preventDefault(); e.stopPropagation(); handlers[e.key](); }
        }
        window.addEventListener("keydown", onKey, true);
        m.onClose(() => window.removeEventListener("keydown", onKey, true));
        render();
        show.focus();
    }

    m.onClose(() => renderTab());
    if (dueAll.length && dueAll.length === dueHere.length) run(dueHere, "due");
    else chooseScope();
}

// ---------- Revision mode (go through notes one at a time) ----------
async function openRevisionMode() {
    const notes = (await videoData()).videoNotes.sort((a, b) => a.seconds - b.seconds);
    if (notes.length === 0) { showToast("No notes on this video yet."); return; }
    let index = 0;
    const m = createModal("Revise notes");
    const meta = el("div", "ytn-meta");
    const metaLeft = el("span");
    const metaRight = el("span");
    meta.append(metaLeft, metaRight);
    const card = el("div", "ytn-card");
    card.style.cursor = "default";
    const timeBtn = button("", "ytn-time");
    timeBtn.style.alignSelf = "center";
    const noteText = el("div", "ytn-card-text");
    card.append(timeBtn, noteText);
    m.body.append(meta, card);
    const foot = m.footer();
    foot.style.justifyContent = "space-between";
    const nav = el("div", "ytn-row");
    const marks = el("div", "ytn-row");
    const labels = { new: "Not reviewed", mastered: "Mastered", revisit: "Revisit later" };
    const render = () => {
        const n = notes[index];
        metaLeft.textContent = `Note ${index + 1} of ${notes.length}`;
        metaRight.textContent = labels[n.revisionStatus || "new"];
        timeBtn.textContent = n.timestamp;
        noteText.textContent = n.text;
    };
    const move = step => { index = (index + step + notes.length) % notes.length; render(); };
    const mark = async status => {
        await store.setRevisionStatus(notes[index].id, status);
        notes[index].revisionStatus = status;
        move(1);
    };
    nav.append(button("←", "ytn-btn ytn-btn-ghost", () => move(-1), { "aria-label": "Previous note" }), button("→", "ytn-btn ytn-btn-ghost", () => move(1), { "aria-label": "Next note" }));
    marks.append(button("Revisit later", "ytn-btn ytn-btn-again", () => mark("revisit")), button("Mastered", "ytn-btn ytn-btn-good", () => mark("mastered")));
    foot.append(nav, marks);
    timeBtn.addEventListener("click", () => Host.seekTo(notes[index].seconds));
    render();
}

// ---------- Progress ----------
async function openProgress() {
    const { flashcards, reviewLog, notes } = await getData();
    const { pet = Game.emptyPet() } = await readStore("pet");
    const now = Date.now();
    const s = SRS.summarise(flashcards, reviewLog, now);
    const m = createModal("Your progress", { wide: true });
    const stats = el("div", "ytn-stats");
    [[s.dueIncludingNew, "due now"], [s.new, "new (never reviewed)"], [s.struggling, "missed last time"],
     [s.learning, "learning"], [s.mastered, "mastered (box 5)"], [pct(s.recall30d), "recall, last 30 days"]]
        .forEach(([v, label]) => { const d = el("div", "ytn-stat"); d.append(el("b", null, String(v)), el("span", null, label)); stats.appendChild(d); });
    m.body.appendChild(stats);
    m.body.appendChild(el("div", "ytn-hint", `Recall = share of due reviews marked “Got it” (${plural(s.reviews30d, "review")} in the last 30 days; practice is not counted). Scheduling is rule-based Leitner boxes, not a trained model.`));

    // Due reviews per day, last 14 days.
    const days = [];
    for (let i = 13; i >= 0; i--) {
        const start = SRS.addDays(now, -i);
        const end = SRS.addDays(now, -i + 1);
        days.push({ start, count: reviewLog.filter(e => e.due && e.at >= start && e.at < end).length });
    }
    const max = Math.max(1, ...days.map(d => d.count));
    m.body.appendChild(el("div", "ytn-field-label", "Due reviews per day, last 14 days"));
    const bars = el("div", "ytn-bars");
    bars.setAttribute("role", "img");
    bars.setAttribute("aria-label", days.map(d => `${formatDate(d.start)}: ${d.count}`).join(", "));
    days.forEach(d => {
        const b = el("div", d.count ? null : "ytn-zero");
        b.style.height = `${Math.max(2, (d.count / max) * 100)}%`;
        b.title = `${formatDate(d.start)}: ${plural(d.count, "review")}`;
        bars.appendChild(b);
    });
    m.body.appendChild(bars);

    const topics = SRS.byTopic(flashcards, reviewLog, now);
    if (topics.length) {
        m.body.appendChild(el("div", "ytn-field-label", "By topic"));
        const table = el("table", "ytn-table");
        const head = el("tr");
        ["Topic", "Cards", "Due", "Mastered", "Missed last time", "Recall"].forEach((h, i) => head.appendChild(el("th", i ? "ytn-num" : null, h)));
        table.appendChild(head);
        topics.forEach(t => {
            const tr = el("tr");
            [t.topic, t.cards, t.due, t.mastered, t.struggling, pct(t.recall30d)].forEach((v, i) => tr.appendChild(el("td", i ? "ytn-num" : null, String(v))));
            table.appendChild(tr);
        });
        m.body.appendChild(table);
    }
    m.body.appendChild(el("div", "ytn-hint", `${plural(notes.length, "note")} on ${plural(new Set(notes.map(n => n.videoId)).size, "video")} · ${pet.xp || 0} xp · streak ${Game.currentStreak(pet, now)} · XP comes from notes (up to ${Game.RULES.noteXpDailyCap}/day) and due reviews only.`));
}

// ---------- Library ----------
async function openLibrary() {
    const m = createModal("Library", { wide: true });
    async function drawVideos() {
        const { notes, flashcards } = await getData();
        const now = Date.now();
        const ids = [...new Set([...notes.map(n => n.videoId), ...flashcards.map(c => c.videoId)])];
        m.body.textContent = "";
        const foot = m.footer();
        foot.appendChild(button("Export everything (JSON)", "ytn-btn", exportAll));
        if (ids.length === 0) { m.body.appendChild(el("div", "ytn-empty", "No notes saved yet on any video.")); return; }
        m.body.appendChild(el("div", "ytn-hint", `${plural(ids.length, "video")} with notes`));
        ids.map(id => {
            const vNotes = notes.filter(n => n.videoId === id);
            const vCards = flashcards.filter(c => c.videoId === id);
            const title = (vNotes[0] && vNotes[0].videoTitle) || (vCards[0] && vCards[0].videoTitle) || id;
            return { id, title, vNotes, vCards, due: vCards.filter(c => SRS.isDue(c, now)).length, last: Math.max(0, ...vNotes.map(n => n.createdAt)) };
        }).sort((a, b) => b.last - a.last).forEach(v => {
            const row = button("", "ytn-video-row");
            row.style.textAlign = "left";
            row.style.width = "100%";
            row.append(el("div", "ytn-video-title", v.title), el("div", "ytn-hint", `${plural(v.vNotes.length, "note")} · ${plural(v.vCards.length, "card")}${v.due ? ` · ${v.due} due` : ""}`));
            row.addEventListener("click", () => drawVideo(v.id));
            m.body.appendChild(row);
        });
    }
    async function drawVideo(id) {
        const { notes, flashcards } = await getData();
        const vNotes = notes.filter(n => n.videoId === id).sort((a, b) => a.seconds - b.seconds);
        const vCards = flashcards.filter(c => c.videoId === id);
        const title = (vNotes[0] && vNotes[0].videoTitle) || id;
        m.body.textContent = "";
        const top = el("div", "ytn-row");
        top.style.justifyContent = "space-between";
        top.append(button("← All videos", "ytn-btn ytn-btn-ghost", drawVideos), button("Export this video", "ytn-btn", () => exportVideo(id, title)));
        m.body.append(top, el("div", "ytn-video-title", title), el("div", "ytn-field-label", "Notes"));
        const list = el("div", "ytn-list");
        list.style.maxHeight = "none";
        vNotes.forEach(n => {
            const item = el("div", "ytn-note");
            item.appendChild(button(n.timestamp, "ytn-time", () => jumpToNote(n), { "aria-label": `Open the video at ${n.timestamp}` }));
            const main = el("div", "ytn-note-main");
            main.appendChild(el("div", null, n.text));
            if (n.topic) main.appendChild(el("span", "ytn-chip ytn-chip-topic", n.topic));
            item.appendChild(main);
            list.appendChild(item);
        });
        m.body.appendChild(list);
        if (vCards.length) {
            m.body.appendChild(el("div", "ytn-field-label", "Flashcards"));
            const now = Date.now();
            vCards.forEach(c => {
                const item = el("div", "ytn-card-item");
                item.append(el("div", "ytn-q", c.question), el("div", "ytn-a", c.answer), cardChips(c, now));
                m.body.appendChild(item);
            });
        }
    }
    drawVideos();
}

function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportAll() {
    const data = await getData();
    downloadJson({ exportedAt: new Date().toISOString(), app: "Mochi Notes", ...data }, `mochi-notes-backup-${new Date().toISOString().slice(0, 10)}.json`);
}

async function exportVideo(videoId, videoTitle) {
    const { notes, flashcards, summaries } = await getData();
    downloadJson({
        exportedAt: new Date().toISOString(), videoId, videoTitle,
        notes: notes.filter(n => n.videoId === videoId),
        flashcards: flashcards.filter(c => c.videoId === videoId),
        summary: summaries[videoId] || null
    }, `mochi-notes-${videoId}.json`);
}

// ---------- Due count, page changes, start-up ----------
function updateDueCount(data) {
    const now = Date.now();
    const dueHere = data.videoCards.filter(c => SRS.isDue(c, now)).length;
    const dueAll = data.flashcards.filter(c => SRS.isDue(c, now)).length;
    const moodChanged = (dueAll > 0) !== (lastDueCount > 0);
    lastDueCount = dueAll;
    if (moodChanged || !document.getElementById("ytn-pet-bubble")?.textContent) renderPet();
    const badge = document.getElementById("ytn-due-badge");
    if (badge) {
        badge.hidden = dueAll === 0;
        badge.textContent = dueHere === dueAll ? `${dueAll} due` : dueHere === 0 ? `${dueAll} due on other videos` : `${dueHere} due here · ${dueAll} total`;
    }
    const reviewBtn = document.getElementById("yt-review-btn");
    if (reviewBtn) reviewBtn.textContent = dueAll > 0 ? `Review cards (${dueAll})` : "Review cards";
}

async function backfillVideoTitle() {
    const id = Host.getVideoId();
    const title = Host.getVideoTitle();
    if (id && title) await store.backfillTitle(id, title).catch(() => {});
}

function refreshForCurrentPage() {
    const box = document.getElementById("yt-notes-box");
    const onVideo = Host.isVideoPage();
    if (box) box.style.display = onVideo ? "flex" : "none";
    if (onVideo) {
        renderTab();
        setTimeout(backfillVideoTitle, 1500); // YouTube updates the title shortly after navigation
    }
}

// Re-draw when data changes in another tab or in the popup.
let redrawTimer = null;
ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (["notes", "flashcards", "summaries"].some(k => k in changes) && !document.querySelector(".ytn-overlay")) {
        clearTimeout(redrawTimer);
        redrawTimer = setTimeout(() => { if (Host.isVideoPage()) renderTab(); }, 150);
    }
});

(async function start() {
    if (document.getElementById("yt-notes-box")) return;
    await store.migrate().catch(e => console.warn("Mochi: migration failed", e));
    createPanel();
    refreshForCurrentPage();
    Host.onNavigate(refreshForCurrentPage);
})();
