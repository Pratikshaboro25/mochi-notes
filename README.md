# ✿ Mochi Notes

*Timestamped notes, AI flashcards and spaced repetition for YouTube lectures, with a little study buddy who grows as you learn.*

A Chrome extension that turns YouTube lectures into something you can actually revise from. Pin notes to the exact second of a video, let AI turn them into flashcards, and review them with spaced repetition so the right cards come back on the right day.

## Why I built this

During my JEE preparation, I learned a lot from YouTube lectures, but revising from them was painful. I couldn't remember where in a video a concept was explained, so I kept rewatching long lectures just to find one idea. I didn't know how to build anything back then.

Recently my sister started her own preparation and ran into exactly the same problem. So I built this for her: a study layer that sits right on top of the YouTube video, so she doesn't have to struggle with it the way I did.

## ✨ Features

### ✿ Mochi, your study buddy
- A small original creature that lives in the study panel and grows as you study
- Every note (+2 XP) and flashcard review (+1, or +2 if you got it right) earns XP. The sprout on Mochi's head grows through five stages, from tiny sprout to full bloom
- A daily streak counts the days in a row you've studied
- Mochi's mood follows your habits: happy when you've studied today, sleepy when flashcards are piling up, and it gently nudges you to review
- Click Mochi to say hi

<img src="screenshots/mochi-stages.png" alt="Mochi's five growth stages" width="420">

**Why:** revision only works if you come back to it. Mochi is a small habit loop (study → XP → growth, plus a daily streak) that makes returning to your flashcards feel rewarding instead of like a chore.

### Capture notes while you watch
- Save a note pinned to the exact second of playback
- Click any note to jump straight back to that moment in the video
- Tag notes as `important`, `revision` or `doubt`
- Search all notes on a video by keyword
- Sort by video timestamp or by date added

<img src="screenshots/panel.png" alt="Study panel with Mochi and timestamped notes" width="700">

### ✨ AI flashcard suggestions
- One click sends the notes on a video that don't have a flashcard yet to an AI: **Google Gemini or OpenAI**, your choice
- The AI writes one question and answer per note, testing understanding rather than word-for-word recall, using only what's in your notes
- **You stay in control:** nothing is saved automatically. You see every suggestion, untick the weak ones and keep the rest
- The AI's response is checked before it's shown: broken output, empty answers and cards that don't match a note are dropped
- **Two providers, automatic fallback:** in Auto mode, if one provider fails (busy, out of quota), Mochi tries the other
- **Never a dead end:** if no AI is available, one click makes *quick cards* on your own computer instead. "Term: meaning" notes become "What is term?" cards, and other notes become fill-in-the-blank cards
- **No model version has to stay right forever:** Automatic mode uses Google's `gemini-flash-latest` alias, and if a model is retired, Mochi asks the provider which models are available and switches by itself
- **Careful with free quotas:** busy errors get one quick retry, but "limit reached" errors are never retried, so a click doesn't burn through your free quota

<img src="screenshots/ai-suggestions.png" alt="AI flashcard suggestions" width="700">

### Flashcards with spaced repetition
- Turn any note into your own question-and-answer flashcard
- Review mode shows only the cards due today. If nothing is due, you can still practise everything
- Each card sits in a box from 1 to 5. Know it and it moves up a box, coming back in 1, 2, 4, 8, then 16 days. Miss it and it goes back to box 1
- The panel header shows how many cards are due on the current video
- Keyboard shortcuts while reviewing: Space to flip, 1 = Again, 2 = Got it, arrow keys to move (YouTube's own shortcuts are paused during review)

<img src="screenshots/review.png" alt="Flashcard review with spaced repetition" width="700">

### A calm, out-of-the-way interface
- A calm study aesthetic: soft pastels (lavender, sage, peach, sky), dotted-paper background, ruled lines on notes and flashcards, serif headings and gentle animations (turned off automatically if your system prefers reduced motion)
- Collapse it to a small bar with one click so it never blocks the video (it remembers your choice)
- Ctrl/Cmd + Enter saves a note; hover a note to make a flashcard or delete it
- Short on-screen messages instead of browser pop-ups, and every dialog closes with Esc

### Revision mode
- Go through a video's notes one at a time
- Mark each as mastered or revisit-later

### Library across all videos
- Browse every video you've taken notes on, grouped by title
- Click a note from any video to open it at the right timestamp in a new tab
- Export everything as JSON, or export a single video's notes and flashcards

### Progress popup
- Click the extension icon to see your notes, videos, flashcards, cards due today, mastered cards and AI cards kept
- AI settings (tucked away until you need them): choose the provider, add a Gemini and/or OpenAI key (stored only in your browser), and pick a model or leave it on Automatic

## 🏗️ How it works

The extension has five parts:

1. **Content script** (`content.js`): runs on YouTube. It reads the page's `<video>` element to capture and jump to timestamps, and builds the whole interface (side panel, flashcard review, library, AI review screen) with plain DOM code, no frameworks. All styles live in one injected stylesheet with `ytn-` prefixed class names so they never clash with YouTube's CSS, and every dialog uses one shared modal component. YouTube doesn't reload the page when you switch videos, so the script listens for YouTube's `yt-navigate-finish` event to refresh the notes and hides the box on pages without a video.
2. **Background service worker** (`background.js`): makes the calls to Gemini or OpenAI, with provider fallback, model discovery, time limits and friendly error messages. Keeping it here means API keys never touch the YouTube page. The content script asks for flashcards with `chrome.runtime.sendMessage`.
3. **Popup** (`popup.html` + `popup.js`): shows progress stats and Mochi, and stores AI settings and keys.
4. **Mochi** (in `content.js`): XP, streak and last study day are stored as one small object. Mochi is drawn as inline SVG; the sprout changes with the growth stage and the face changes with the mood (studied today, cards due, or neither).
5. **Storage** (`chrome.storage.local`): notes and flashcards are saved as lists in the browser, filtered by video ID when read and grouped for the library. Every save reads the current data, updates it and writes it back.

No build step, no npm install, no dependencies.

## 🛠️ Tech

Vanilla JavaScript (ES6+, async/await), Chrome Extension Manifest V3, `chrome.storage.local`, Gemini API, OpenAI API.

## 📂 Project structure

```
mochi-notes/
├── manifest.json     # Extension config, permissions, scripts
├── content.js        # Notes, flashcards, spaced repetition, revision, library, export, AI review screen
├── background.js     # Gemini/OpenAI calls, fallback and checking of the AI response
├── popup.html        # Toolbar popup: stats, Mochi and AI settings
└── popup.js          # Popup logic
```

## 🚀 Install locally

1. Download or clone this repo
2. Go to `chrome://extensions` (or `brave://extensions` in Brave)
3. Turn on **Developer mode** (top right)
4. Click **Load unpacked** and select this folder
5. Open any YouTube video. The study panel appears on the right
6. For AI flashcards: get a free key at [Google AI Studio](https://aistudio.google.com) and/or an [OpenAI API key](https://platform.openai.com/api-keys), click the extension icon, open **AI flashcard settings**, paste it and click **Save**

## 🧠 What I learned

This was my first Chrome extension, built from scratch without a starter template.

- **Content scripts live in their own world:** a content script runs separately from both the YouTube page and the extension popup. Getting notes to control the YouTube player meant understanding this boundary early.
- **Async saves can overwrite each other:** an early version of revision mode lost data when I clicked quickly, because each click re-read storage before the previous save had finished. I fixed it by loading the data once per session and writing back a single updated copy.
- **Building UI without a framework:** every overlay, list and form is built with `document.createElement`. It's more code than React, but it showed me what a framework normally hides.
- **Never trust displayed text:** notes are shown with `textContent`, not `innerHTML`, so anything typed into a note is displayed as text and never runs as code.
- **AI output needs checking:** asking the model for JSON isn't enough. Every suggestion is validated and reviewed by the student before it becomes a flashcard.

## 🗺️ What's next

- Edit existing notes (right now you delete and re-create)
- Use the video transcript so AI can suggest notes for parts you skipped
- One daily review session across all videos, not just the current one

## 👤 Author

Built by **Pratiksha Boro**
LinkedIn: https://www.linkedin.com/in/pratiksha-8a175424b/
