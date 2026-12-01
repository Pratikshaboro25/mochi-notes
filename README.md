# 📝 YouTube Notes & Flashcards

A Chrome extension that turns YouTube into a study tool — capture timestamped notes as you watch, turn them into custom flashcards, and review everything with a built-in spaced-practice workflow. Built entirely with vanilla JavaScript and the Chrome Extension APIs, with zero external dependencies.

## Why

Watching educational content on YouTube is easy. Retaining it isn't. This extension closes that gap directly inside the page you're already watching — no tab-switching, no separate app, no copy-pasting timestamps by hand.

## ✨ Features

**Capture**
- Save a note pinned to the exact second of playback
- Click any note to jump straight back to that moment
- Tag notes as `important`, `revision`, or `doubt`
- Live keyword search across all notes for a video
- Sort by video timestamp or by date added

  <img width="342" height="627" alt="image" src="https://github.com/user-attachments/assets/c96c7a06-b999-4b23-969e-bb3dfe4a228d" />


**Flashcards**
- Turn any note into a custom question/answer flashcard through a guided editor
- Full review mode: flip cards, navigate with prev/next, grade yourself known/unknown
- Review progress persists across sessions

  <img width="485" height="347" alt="image" src="https://github.com/user-attachments/assets/abc85903-7813-45bd-800b-8cf50036bc54" />


**Revision Mode**
- Cycle through a video's raw notes one at a time
- Mark each as mastered or revisit-later, independent of the flashcard system

**Cross-video Library**
- Browse every video you've ever taken notes on, grouped by title
- Jump to a note from a *different* video — opens it at the right timestamp in a new tab
- Export everything as JSON, or export a single video's notes + flashcards individually

## 🏗️ How it works

The extension has two moving parts:

1. **A content script** injected into `youtube.com/watch*` pages. It reads the native `<video>` element directly to capture/seek timestamps, and builds the entire UI — capture box, review overlays, browser modal — through dynamic DOM construction (no HTML templates, no frameworks).
2. **`chrome.storage.local`** as the persistence layer. Notes and flashcards are stored as flat arrays, filtered by video ID at read time and grouped on demand for the cross-video browser. All storage operations are async and built around a consistent read-modify-write pattern.

No build step, no bundler, no npm install — just three files.

## 🛠️ Tech

Vanilla JavaScript (ES6+, async/await), Chrome Extension Manifest V3, `chrome.storage.local`. No React, no frameworks, no dependencies.

## 📂 Project structure
YT-notes/
├── manifest.json     # Extension config, permissions, content script registration
├── content.js        # All logic: capture, storage, UI, flashcards, revision, export
└── popup.html         # Toolbar popup

## 🚀 Install locally

1. Clone this repo
2. Go to `chrome://extensions`
3. Enable **Developer Mode** (top right)
4. Click **Load unpacked** and select this folder
5. Open any YouTube video — the note box appears in the bottom-right corner

## 🧠 What I learned

This was my first Chrome extension, built from scratch without any starter templates. A few things stood out along the way:

- **Content script isolation** — a content script runs in its own JS world, separate from both the page and the extension popup. Getting notes to actually control the YouTube player meant understanding this boundary early.
- **Async storage race conditions** — an early version of Revision Mode let rapid clicks overwrite each other's saves, because each click independently re-read storage before the previous write had finished. Fixed by loading the data once per session and writing back a single updated reference, instead of re-fetching on every action.
- **Building UI without a framework** — every overlay, list, and form is constructed with `document.createElement` and manual event listeners. It's more verbose than JSX, but it forced a much closer understanding of what a framework normally abstracts away.

- **Safe rendering** — note text is rendered with `textContent` rather than `innerHTML`, so anything typed into a note is displayed as text and never executed as HTML.

## 🗺️ Possible next steps

- Inline editing of existing notes (currently delete-and-recreate only)
- Auto-generated flashcard suggestions from note text
- Spaced-repetition scheduling for flashcard review

## 👤 Author

Built by Pratiksha Boro, IIT Kharagpur
