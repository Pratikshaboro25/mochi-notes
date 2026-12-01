# 📝 YouTube Notes & Flashcards

A Chrome extension that turns YouTube into a study tool: capture timestamped notes as you watch, let AI turn them into flashcards, and review with spaced repetition so you revise the right cards on the right day. Built with vanilla JavaScript and the Chrome Extension APIs, with zero external dependencies.

## Why

Watching educational content on YouTube is easy. Retaining it isn't. Students rewatch whole videos to find one concept, and notes taken while watching rarely get revised. This extension closes that gap directly inside the page you're already watching: no tab-switching, no separate app, no copy-pasting timestamps by hand.

## ✨ Features

**Capture**
- Save a note pinned to the exact second of playback
- Click any note to jump straight back to that moment
- Tag notes as `important`, `revision`, or `doubt`
- Live keyword search across all notes for a video
- Sort by video timestamp or by date added

<!-- Screenshot: note box on a YouTube video -->

**✨ AI flashcard suggestions** (new in v0.2)
- One click sends the notes on a video that don't have a flashcard yet to Google's Gemini model
- The model writes a question/answer pair per note, testing understanding rather than word-for-word recall, and is told to use only what's in the notes
- Nothing is saved automatically: you see every suggestion, untick the weak ones and keep the rest
- AI output is validated before it's shown (bad JSON, empty answers and unknown notes are dropped)

<!-- Screenshot: AI suggestions review screen -->

**Flashcards with spaced repetition** (new in v0.2)
- Turn any note into a custom question/answer flashcard through a guided editor
- Review mode shows only the cards due today; if nothing is due you can still practise everything
- Leitner system: each card sits in box 1 to 5. Knowing it moves it up a box (next review in 1, 2, 4, 8, then 16 days); missing it sends it back to box 1
- The review button shows how many cards are due on the current video

<!-- Screenshot: flashcard review -->

**Progress popup** (new in v0.2)
- Notes, videos, flashcards, cards due today, mastered cards and AI cards kept, across every video
- Where you paste your Gemini API key (stored only in your browser)

**Revision Mode**
- Cycle through a video's raw notes one at a time
- Mark each as mastered or revisit-later, independent of the flashcard system

**Cross-video Library**
- Browse every video you've ever taken notes on, grouped by title
- Jump to a note from a *different* video: it opens at the right timestamp in a new tab
- Export everything as JSON, or export a single video's notes + flashcards individually

## 🏗️ How it works

The extension has four parts:

1. **A content script** (`content.js`) injected into YouTube. It reads the native `<video>` element directly to capture/seek timestamps, and builds the entire UI (capture box, review overlays, library, AI review screen) through dynamic DOM construction, with no HTML templates or frameworks. YouTube is a single-page app, so the script listens for YouTube's `yt-navigate-finish` event to refresh notes when you switch videos and hides the box on non-video pages.
2. **A background service worker** (`background.js`) that makes the Gemini API call. Keeping the call here means the API key never touches the YouTube page, and the request isn't subject to the page's restrictions. The content script asks for flashcards with `chrome.runtime.sendMessage`.
3. **A popup** (`popup.html` + `popup.js`) for progress stats and the API key.
4. **`chrome.storage.local`** as the persistence layer. Notes and flashcards are stored as flat arrays, filtered by video ID at read time and grouped on demand for the library. All storage operations are async and use a consistent read-modify-write pattern.

No build step, no bundler, no npm install.

## 🛠️ Tech

Vanilla JavaScript (ES6+, async/await), Chrome Extension Manifest V3, `chrome.storage.local`, Gemini API. No React, no frameworks, no dependencies.

## 📂 Project structure

```
YT-notes/
├── manifest.json     # Extension config, permissions, scripts
├── content.js        # Capture, storage, UI, flashcards, spaced repetition, revision, export, AI review screen
├── background.js     # Gemini API call + validation of the AI response
├── popup.html        # Toolbar popup: stats + API key
└── popup.js          # Popup logic
```

## 🚀 Install locally

1. Clone this repo
2. Go to `chrome://extensions` (or `brave://extensions` in Brave)
3. Enable **Developer Mode** (top right)
4. Click **Load unpacked** and select this folder
5. Open any YouTube video: the note box appears in the bottom-right corner
6. For AI flashcards: get a free API key at [Google AI Studio](https://aistudio.google.com), click the extension icon and paste it in

## 🧠 What I learned

This was my first Chrome extension, built from scratch without any starter templates. A few things stood out along the way:

- **Content script isolation**: a content script runs in its own JS world, separate from both the page and the extension popup. Getting notes to actually control the YouTube player meant understanding this boundary early.
- **Async storage race conditions**: an early version of Revision Mode let rapid clicks overwrite each other's saves, because each click independently re-read storage before the previous write had finished. Fixed by loading the data once per session and writing back a single updated reference, instead of re-fetching on every action.
- **Building UI without a framework**: every overlay, list, and form is constructed with `document.createElement` and manual event listeners. It's more verbose than JSX, but it forced a much closer understanding of what a framework normally abstracts away.
- **Safe rendering**: note text is rendered with `textContent` rather than `innerHTML`, so anything typed into a note is displayed as text and never executed as HTML.

## 🗺️ Possible next steps

- Inline editing of existing notes (currently delete-and-recreate only)
- Pull the video transcript so AI can suggest notes for parts you skipped
- A daily "due across all videos" review session instead of per video

## 👤 Author

Built by Pratiksha Boro, IIT Kharagpur
