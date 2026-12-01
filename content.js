let sortMode = "timestamp";

function getVideoId(){
    const params = new URLSearchParams(location.search);
    return params.get("v");
}

function getVideoTitle(){
    const raw = document.title || "Untitled video";
    return raw.replace(/ - YouTube$/, "");
}

function formatTime(totalSeconds){
    const s = Math.floor(totalSeconds);
    const minutes = Math.floor(s/60);
    const seconds = s%60;
    return `${minutes}:${String(seconds).padStart(2,"0")}`;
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

function makeNoteLine(note){
    const wrap = document.createElement("span");
    const time = document.createElement("b");
    time.style.color = "#f66";
    time.textContent = note.timestamp;
    wrap.appendChild(time);
    wrap.appendChild(document.createTextNode(" — " + note.text));
    if (note.tag && note.tag !== "none") {
        const tag = document.createElement("i");
        tag.style.color = "#8cf";
        tag.textContent = ` [${note.tag}]`;
        wrap.appendChild(tag);
    }
    return wrap;
}

async function saveNote(text, tag = "none"){
    const video = document.querySelector("video");
    if (!video || !getVideoId()) {
        alert("Open a YouTube video to save a note.");
        return;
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
    await chrome.storage.local.set({notes: notes});

}

function createNoteBox(){
    const searchBox = document.createElement("input");
    searchBox.placeholder = "Search notes...";
    searchBox.style.cssText = "width:100%; margin-bottom:6px; box-sizing:border-box;";
    searchBox.addEventListener("input", () => {
        renderNotes(searchBox.value);
    });

    const box = document.createElement("div");
    box.id = "yt-notes-box";
    box.style.cssText = "position:fixed; bottom:200px; right:20px; z-index:99999;" + "background:#222; color:#fff; padding:12px; border-radius:8px;" + "width:240px; font-family:sans-serif; box-shadow:0 2px 10px rgba(0,0,0,0.5);";

    const tagSelect = document.createElement("select");
    tagSelect.style.cssText = "width:100%; margin-bottom:6px;";
    ["none", "important", "revision", "doubt"].forEach(tag => {
        const opt = document.createElement("option");
        opt.value = tag;
        opt.textContent = tag;
        tagSelect.appendChild(opt);
    });

    const input = document.createElement("textarea");
    input.placeholder = "Write a note...";
    input.style.cssText = "width:100%; height:50px; margin-bottom:8px; box-sizing:border-box;";

    const button = document.createElement("button");
    button.textContent = "Save Note";
    button.style.cssText = "width:100%; padding:6px; cursor:pointer; background:#c00;" + "color:#fff; border:none; border-radius:4px;";

    button.addEventListener("click", () => {
        const text = input.value.trim();
        if (text === "") return;
        saveNote(text, tagSelect.value).then(() => {
            input.value = "";
            tagSelect.value = "none";
            renderNotes();
        });
    });

    const list = document.createElement("div");
    list.id = "yt-notes-list";
    list.style.cssText = "max-height:150px; overflow-y:auto; margin-bottom:8px; font-size:13px;";

    const aiBtn = document.createElement("button");
    aiBtn.textContent = "✨ AI flashcards from my notes";
    aiBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; margin-bottom:6px;" + "background:#a0522d; color:#fff; border:none; border-radius:4px;";
    aiBtn.addEventListener("click", openAiGenerator);

    const reviewBtn = document.createElement("button");
    reviewBtn.id = "yt-review-btn";
    reviewBtn.textContent = "📚 Review Flashcards";
    reviewBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; margin-bottom:6px;" + "background:#339; color:#fff; border:none; border-radius:4px;";
    reviewBtn.addEventListener("click", openReviewMode);

    const reviseBtn = document.createElement("button");
    reviseBtn.textContent = "🔁 Revise Notes";
    reviseBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; margin-bottom:6px;" + "background:#663399; color:#fff; border:none; border-radius:4px;";
    reviseBtn.addEventListener("click", openRevisionMode);

    const browseBtn = document.createElement("button");
    browseBtn.textContent = "📂 All Videos";
    browseBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; margin-bottom:6px;" + "background:#227755; color:#fff; border:none; border-radius:4px;";
    browseBtn.addEventListener("click", openAllVideosBrowser);

    const sortBtn = document.createElement("button");
    sortBtn.textContent = "Sort: Timestamp";
    sortBtn.style.cssText = "width:100%; padding:4px; margin-bottom:6px; cursor:pointer; font-size:12px;" + "background:#444; color:#fff; border:none; border-radius:4px;";
    sortBtn.addEventListener("click", () => {
        sortMode = sortMode === "timestamp" ? "created" : "timestamp";
        sortBtn.textContent = sortMode === "timestamp" ? "Sort: Timestamp" : "Sort: Date Added";
        renderNotes(searchBox.value);
    });

    const exportBtn = document.createElement("button");
    exportBtn.textContent = "🌍 Export All Videos";
    exportBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; margin-bottom:6px;" + "background:#555; color:#fff; border:none; border-radius:4px;";
    exportBtn.addEventListener("click", exportAllData);

    box.appendChild(aiBtn);
    box.appendChild(reviewBtn);
    box.appendChild(reviseBtn);
    box.appendChild(browseBtn);
    box.appendChild(exportBtn);
    box.appendChild(sortBtn);
    box.appendChild(searchBox);
    box.appendChild(list);
    box.appendChild(tagSelect);
    box.appendChild(input);
    box.appendChild(button);

    document.body.appendChild(box);
}

createNoteBox();
refreshForCurrentPage();

// YouTube is a single-page app: moving to another video doesn't reload the page,
// so the content script isn't re-run. YouTube fires this event after each navigation.
document.addEventListener("yt-navigate-finish", refreshForCurrentPage);

function refreshForCurrentPage(){
    const box = document.getElementById("yt-notes-box");
    const onVideoPage = location.pathname === "/watch" && getVideoId();
    if (box) box.style.display = onVideoPage ? "block" : "none";
    if (onVideoPage) {
        renderNotes();
        backfillVideoTitle();
    }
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

async function renderNotes(searchTerm = ""){
    const list = document.getElementById("yt-notes-list");
    if (!list) return;

    list.innerHTML = "";

    let notes = await getNotesForCurrentVideo();

    if (searchTerm.trim() !== "") {
        const term = searchTerm.toLowerCase();
        notes = notes.filter(note =>
            note.text.toLowerCase().includes(term) ||
            (note.tag && note.tag.toLowerCase().includes(term))
        );
    }

    notes.sort((a, b) => {
        if (sortMode === "timestamp") {
            return a.seconds - b.seconds;
        } else {
            return a.createdAt - b.createdAt;
        }
    });

    notes.forEach(note => {
        const item = document.createElement("div");
        item.style.cssText = "padding:4px 0; border-bottom:1px solid #444; cursor:pointer;" + "display:flex; justify-content:space-between; align-items:center;";

        const textPart = makeNoteLine(note);
        textPart.addEventListener("click", () => {
            seekTo(note.seconds);
        });

        const flashcardBtn = document.createElement("button");
        flashcardBtn.textContent = "📝";
        flashcardBtn.title = "Create Flashcard";
        flashcardBtn.style.cssText = "background:none; border:none; color:#8cf; cursor:pointer; font-size:14px;";
        flashcardBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openFlashcardEditor(note, note.text, () => {
                flashcardBtn.textContent = "✅";
            });
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.textContent = "×";
        deleteBtn.style.cssText = "background:none; border:none; color:#aaa; cursor:pointer; font-size:16px;";
        deleteBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            await deleteNote(note.id);
        });

        item.appendChild(textPart);
        item.appendChild(flashcardBtn);
        item.appendChild(deleteBtn);
        list.appendChild(item);
    });

    updateDueCount();
}

async function updateDueCount(){
    const reviewBtn = document.getElementById("yt-review-btn");
    if (!reviewBtn) return;
    const cards = await getFlashcardsForCurrentVideo();
    const due = cards.filter(isDue).length;
    reviewBtn.textContent = due > 0 ? `📚 Review Flashcards (${due} due)` : "📚 Review Flashcards";
}

async function deleteNote(noteId){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const updatedNotes = allNotes.filter(note => note.id !== noteId);
    await chrome.storage.local.set({ notes: updatedNotes });
    renderNotes();
}

async function markRevisionStatus(noteId, status){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const updated = allNotes.map(n => n.id === noteId ? { ...n, revisionStatus: status } : n);
    await chrome.storage.local.set({ notes: updated });
}

async function saveFlashcard(question, answer, videoId, noteId, source = "manual"){
    const card = {
        id: crypto.randomUUID(),
        videoId: videoId,
        noteId: noteId,
        question: question,
        answer: answer,
        status: "new",
        source: source,       // "manual" or "ai"
        box: 1,
        nextReview: Date.now(), // a new card is due straight away
        createdAt: Date.now()
    };

    const result = await chrome.storage.local.get("flashcards");
    const cards = result.flashcards || [];
    cards.push(card);
    await chrome.storage.local.set({flashcards: cards});

}

async function getFlashcardsForCurrentVideo(){
    const result = await chrome.storage.local.get("flashcards");
    const allCards = result.flashcards || [];
    const currentVideoId = getVideoId();
    return allCards.filter(card => card.videoId === currentVideoId);
}

function openFlashcardEditor(note, defaultAnswer, onSaved){
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%;" + "background:rgba(0,0,0,0.85); z-index:999999; display:flex;" + "align-items:center; justify-content:center; font-family:sans-serif;";

    const panel = document.createElement("div");
    panel.style.cssText = "background:#222; color:#fff; padding:20px; border-radius:10px; width:280px;";

    const title = document.createElement("div");
    title.textContent = "Create flashcard";
    title.style.cssText = "font-size:14px; margin-bottom:10px; color:#8cf;";

    const qLabel = document.createElement("div");
    qLabel.textContent = "Question";
    qLabel.style.cssText = "font-size:12px; color:#aaa; margin-bottom:4px;";

    const qInput = document.createElement("textarea");
    qInput.placeholder = "e.g. What is a closure?";
    qInput.style.cssText = "width:100%; height:50px; margin-bottom:10px; box-sizing:border-box;";

    const aLabel = document.createElement("div");
    aLabel.textContent = "Answer";
    aLabel.style.cssText = "font-size:12px; color:#aaa; margin-bottom:4px;";

    const aInput = document.createElement("textarea");
    aInput.value = defaultAnswer || "";
    aInput.style.cssText = "width:100%; height:50px; margin-bottom:14px; box-sizing:border-box;";

    const saveBtn = document.createElement("button");
    saveBtn.textContent = "Save flashcard";
    saveBtn.style.cssText = "width:100%; padding:8px; margin-bottom:6px; cursor:pointer;" + "background:#339; color:#fff; border:none; border-radius:4px;";

    const cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.style.cssText = "width:100%; padding:6px; cursor:pointer; background:none; color:#888; border:none;";

    saveBtn.addEventListener("click", async () => {
        const question = qInput.value.trim();
        const answer = aInput.value.trim();
        if (question === "" || answer === "") return;
        await saveFlashcard(question, answer, note.videoId, note.id);
        overlay.remove();
        if (onSaved) onSaved();
        updateDueCount();
    });

    cancelBtn.addEventListener("click", () => overlay.remove());

    panel.appendChild(title);
    panel.appendChild(qLabel);
    panel.appendChild(qInput);
    panel.appendChild(aLabel);
    panel.appendChild(aInput);
    panel.appendChild(saveBtn);
    panel.appendChild(cancelBtn);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    qInput.focus();
}

async function openReviewMode(){
    const allCards = await getFlashcardsForCurrentVideo();
    if (allCards.length === 0) {
        alert("No flashcards available for this video.");
        return;
    }

    // Review only what's due. If nothing is due, allow extra practice on everything.
    const dueCards = allCards.filter(isDue);
    const cards = dueCards.length > 0 ? dueCards : allCards;
    const sessionLabel = dueCards.length > 0 ? "Due today" : "Nothing due, extra practice";

    let index = 0;
    let showingAnswer = false;

    const overlay = document.createElement("div");
    overlay.id = "yt-flashcard-overlay";
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%;" + "background:rgba(0,0,0,0.8); z-index:999999; display:flex;" + "justify-content:center; align-items:center; font-family:sans-serif;";

    const panel = document.createElement("div");
    panel.style.cssText = "background:#222; color:#fff; padding:24px; border-radius:10px;" + "width:320px;";

    const counter = document.createElement("div");
    counter.style.cssText = "font-size:12px; color:#aaa; margin-bottom:10px;";

    const cardText = document.createElement("div");
    cardText.style.cssText = "min-height:80px; display:flex; align-items:center; justify-content:center;" + "font-size:16px; cursor:pointer; padding:10px; background:#333; border-radius:6px;";

    const hint = document.createElement("div");
    hint.style.cssText = "font-size:11px; color:#888; margin-top:6px;";
    hint.textContent = "Click the card to flip";

    function renderCard(){
        const card = cards[index];
        showingAnswer = false;
        counter.textContent = `${sessionLabel} · Card ${index + 1} of ${cards.length} · Box ${card.box || 1} of 5`;
        cardText.textContent = card.question;
    }

    cardText.addEventListener("click", () => {
        const card = cards[index];
        showingAnswer = !showingAnswer;
        cardText.textContent = showingAnswer ? card.answer : card.question;
    });

    const controls = document.createElement("div");
    controls.style.cssText = "display:flex; justify-content:space-between; margin-top:16px; gap:6px;";

    const prevBtn = document.createElement("button");
    prevBtn.textContent = "◀️ Prev";

    const unknownBtn = document.createElement("button");
    unknownBtn.textContent = "❌";
    unknownBtn.title = "Mark unknown";

    const knownBtn = document.createElement("button");
    knownBtn.textContent = "✅";
    knownBtn.title = "Mark known";

    const nextBtn = document.createElement("button");
    nextBtn.textContent = "Next ▶️";

    [prevBtn, unknownBtn, knownBtn, nextBtn].forEach(btn => {
        btn.style.cssText = "flex:1; background:#444; border:none; color:#fff;" + "padding:8px; border-radius:4px; cursor:pointer;";
    });

    prevBtn.addEventListener("click", () => {
        index = (index - 1 + cards.length) % cards.length;
        renderCard();
    });

    nextBtn.addEventListener("click", () => {
        index = (index + 1) % cards.length;
        renderCard();
    });

    async function markStatus(known) {
        const scheduled = scheduleCard(cards[index], known);
        cards[index] = scheduled;
        const result = await chrome.storage.local.get("flashcards");
        const storedCards = result.flashcards || [];
        const updated = storedCards.map(c => c.id === scheduled.id ? scheduled : c);
        await chrome.storage.local.set({ flashcards: updated });
        index = (index + 1) % cards.length;
        renderCard();
    }

    knownBtn.addEventListener("click", () => markStatus(true));
    unknownBtn.addEventListener("click", () => markStatus(false));

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "Close";
    closeBtn.style.cssText = "margin-top:14px; width:100%; border:none;" + "background:none; color:#888; cursor:pointer;";
    closeBtn.addEventListener("click", () => {
        overlay.remove();
        updateDueCount();
    });

    controls.appendChild(prevBtn);
    controls.appendChild(unknownBtn);
    controls.appendChild(knownBtn);
    controls.appendChild(nextBtn);

    panel.appendChild(counter);
    panel.appendChild(cardText);
    panel.appendChild(hint);
    panel.appendChild(controls);
    panel.appendChild(closeBtn);

    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    renderCard();
}

async function openRevisionMode(){
    const result = await chrome.storage.local.get("notes");
    const allNotes = result.notes || [];
    const notes = allNotes.filter(note => note.videoId === getVideoId());
    if (notes.length === 0) {
        alert("No notes available for this video.");
        return;
    }

    let index = 0;

    const overlay = document.createElement("div");
    overlay.id = "yt-revision-overlay";
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%;" + "background:rgba(0,0,0,0.8); z-index:999999; display:flex;" + "justify-content:center; align-items:center; font-family:sans-serif;";

    const panel = document.createElement("div");
    panel.style.cssText = "background:#222; color:#fff; padding:24px; border-radius:10px;" + "width:320px;";

    const counter = document.createElement("div");
    counter.style.cssText = "font-size:12px; color:#aaa; margin-bottom:10px;";

    const noteText = document.createElement("div");
    noteText.style.cssText = "min-height:80px; display:flex; align-items:center; justify-content:center;" + "font-size:15px; padding:10px; background:#333; border-radius:6px; text-align:center;";

    function renderNote(){
        const note = notes[index];
        const status = note.revisionStatus || "new";
        counter.textContent = `Note ${index + 1} of ${notes.length} — ${status}`;
        noteText.textContent = "";
        const time = document.createElement("b");
        time.style.color = "#f66";
        time.textContent = note.timestamp;
        noteText.appendChild(time);
        noteText.appendChild(document.createElement("br"));
        noteText.appendChild(document.createTextNode(note.text));
    }

    const controls = document.createElement("div");
    controls.style.cssText = "display:flex; justify-content:space-between; margin-top:16px; gap:6px;";

    const prevBtn = document.createElement("button");
    prevBtn.textContent = "◀️ Prev";

    const revisitBtn = document.createElement("button");
    revisitBtn.textContent = "🔁";
    revisitBtn.title = "Mark revisit later";

    const masteredBtn = document.createElement("button");
    masteredBtn.textContent = "✅";
    masteredBtn.title = "Mark mastered";

    const nextBtn = document.createElement("button");
    nextBtn.textContent = "Next ▶️";

    [prevBtn, revisitBtn, masteredBtn, nextBtn].forEach(btn => {
        btn.style.cssText = "flex:1; background:#444; border:none; color:#fff;" + "padding:8px; border-radius:4px; cursor:pointer; font-size:12px;";
    });

    prevBtn.addEventListener("click", () => {
        index = (index - 1 + notes.length) % notes.length;
        renderNote();
    });

    nextBtn.addEventListener("click", () => {
        index = (index + 1) % notes.length;
        renderNote();
    });

    async function markAndAdvance(status) {
        notes[index].revisionStatus = status;
        await chrome.storage.local.set({ notes: allNotes });
        index = (index + 1) % notes.length;
        renderNote();
    }

    masteredBtn.addEventListener("click", () => markAndAdvance("mastered"));
    revisitBtn.addEventListener("click", () => markAndAdvance("revisit"));

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "Close";
    closeBtn.style.cssText = "margin-top:14px; width:100%; border:none;" + "background:none; color:#888; cursor:pointer;";
    closeBtn.addEventListener("click", () => overlay.remove());

    controls.appendChild(prevBtn);
    controls.appendChild(revisitBtn);
    controls.appendChild(masteredBtn);
    controls.appendChild(nextBtn);

    panel.appendChild(counter);
    panel.appendChild(noteText);
    panel.appendChild(controls);
    panel.appendChild(closeBtn);

    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    renderNote();
}

async function exportAllData(){
    const notesResult = await chrome.storage.local.get("notes");
    const cardsResult = await chrome.storage.local.get("flashcards");

    const data = {
        exportedAt: new Date().toISOString(),
        notes: notesResult.notes || [],
        flashcards: cardsResult.flashcards || []
    };

    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `yt-notes-backup-${Date.now()}.json`;
    a.click();

    URL.revokeObjectURL(url);
}

async function exportVideoData(videoId, videoTitle){
    const notesResult = await chrome.storage.local.get("notes");
    const cardsResult = await chrome.storage.local.get("flashcards");

    const notes = (notesResult.notes || []).filter(n => n.videoId === videoId);
    const flashcards = (cardsResult.flashcards || []).filter(c => c.videoId === videoId);

    const data = {
        exportedAt: new Date().toISOString(),
        videoId: videoId,
        videoTitle: videoTitle,
        notes: notes,
        flashcards: flashcards
    };

    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `yt-notes-${videoId}.json`;
    a.click();

    URL.revokeObjectURL(url);
}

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
        alert("No notes saved yet across any video.");
        return;
    }

    const overlay = document.createElement("div");
    overlay.id = "yt-browser-overlay";
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%;" + "background:rgba(0,0,0,0.85); z-index:999999; display:flex;" + "align-items:center; justify-content:center; font-family:sans-serif;";

    const panel = document.createElement("div");
    panel.style.cssText = "background:#222; color:#fff; padding:20px; border-radius:10px;" + "width:360px; max-height:70vh; overflow-y:auto; box-sizing:border-box;";

    const title = document.createElement("div");
    title.textContent = "📂 All Videos";
    title.style.cssText = "font-size:16px; margin-bottom:12px; color:#8cf;";

    const listWrap = document.createElement("div");

    function renderVideoList(){
        listWrap.innerHTML = "";
        groups.forEach(group => {
            const row = document.createElement("div");
            row.style.cssText = "padding:8px; margin-bottom:6px; background:#333; border-radius:6px; cursor:pointer;";
            const rowTitle = document.createElement("b");
            rowTitle.textContent = group.videoTitle;
            const rowCount = document.createElement("span");
            rowCount.style.cssText = "font-size:12px;color:#aaa;";
            rowCount.textContent = `${group.notes.length} note(s)`;
            row.appendChild(rowTitle);
            row.appendChild(document.createElement("br"));
            row.appendChild(rowCount);
            row.addEventListener("click", () => renderNotesForVideo(group));
            listWrap.appendChild(row);
        });
    }

    function renderNotesForVideo(group){
        listWrap.innerHTML = "";

        const backBtn = document.createElement("button");
        backBtn.textContent = "← Back to videos";
        backBtn.style.cssText = "margin-bottom:10px; background:none; border:none; color:#8cf; cursor:pointer;";
        backBtn.addEventListener("click", renderVideoList);

        const videoTitleEl = document.createElement("div");
        videoTitleEl.textContent = group.videoTitle;
        videoTitleEl.style.cssText = "font-weight:bold; margin-bottom:8px;";

        const exportVideoBtn = document.createElement("button");
        exportVideoBtn.textContent = "💾 Export this video's data";
        exportVideoBtn.style.cssText = "width:100%; padding:6px; margin-bottom:10px; cursor:pointer;" + "background:#555; color:#fff; border:none; border-radius:4px;";
        exportVideoBtn.addEventListener("click", () => exportVideoData(group.videoId, group.videoTitle));

        listWrap.appendChild(backBtn);
        listWrap.appendChild(videoTitleEl);
        listWrap.appendChild(exportVideoBtn);

        group.notes
            .slice()
            .sort((a, b) => a.seconds - b.seconds)
            .forEach(note => {
                const item = document.createElement("div");
                item.style.cssText = "padding:6px 0; border-bottom:1px solid #444; cursor:pointer;";
                item.appendChild(makeNoteLine(note));
                item.addEventListener("click", () => {
                    openVideoAt(note.videoId, note.seconds);
                });
                listWrap.appendChild(item);
            });
    }

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "Close";
    closeBtn.style.cssText = "margin-top:14px; width:100%; border:none;" + "background:none; color:#888; cursor:pointer;";
    closeBtn.addEventListener("click", () => overlay.remove());

    panel.appendChild(title);
    panel.appendChild(listWrap);
    panel.appendChild(closeBtn);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    renderVideoList();
}
// ---------- AI flashcard suggestions ----------
// Sends this video's notes (only ones that don't already have a flashcard) to the
// background worker, which asks Gemini for question/answer pairs. Nothing is saved
// automatically: the student reviews each suggestion and keeps only the good ones.
async function openAiGenerator(){
    const notes = await getNotesForCurrentVideo();
    const cards = await getFlashcardsForCurrentVideo();
    const notesWithCard = new Set(cards.map(c => c.noteId));
    const pending = notes
        .filter(n => !notesWithCard.has(n.id))
        .sort((a, b) => a.seconds - b.seconds);

    if (pending.length === 0) {
        alert(notes.length === 0
            ? "Write a few notes on this video first."
            : "Every note on this video already has a flashcard.");
        return;
    }

    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%;" + "background:rgba(0,0,0,0.85); z-index:999999; display:flex;" + "align-items:center; justify-content:center; font-family:sans-serif;";

    const panel = document.createElement("div");
    panel.style.cssText = "background:#222; color:#fff; padding:20px; border-radius:10px;" + "width:380px; max-height:75vh; overflow-y:auto; box-sizing:border-box;";

    const title = document.createElement("div");
    title.textContent = "✨ AI flashcard suggestions";
    title.style.cssText = "font-size:16px; margin-bottom:10px; color:#8cf;";

    const status = document.createElement("div");
    status.textContent = `Reading ${pending.length} note(s) and writing questions...`;
    status.style.cssText = "font-size:13px; color:#ccc; margin-bottom:10px;";

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "Close";
    closeBtn.style.cssText = "margin-top:10px; width:100%; border:none; background:none; color:#888; cursor:pointer;";
    closeBtn.addEventListener("click", () => overlay.remove());

    panel.appendChild(title);
    panel.appendChild(status);
    panel.appendChild(closeBtn);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    let response;
    try {
        response = await chrome.runtime.sendMessage({
            type: "GENERATE_FLASHCARDS",
            videoTitle: getVideoTitle(),
            notes: pending.map(n => ({ id: n.id, timestamp: n.timestamp, text: n.text }))
        });
    } catch (e) {
        response = { ok: false, error: "Extension was reloaded. Refresh this YouTube tab and try again." };
    }

    if (!response || !response.ok) {
        status.textContent = (response && response.error) || "Something went wrong. Try again.";
        status.style.color = "#f88";
        return;
    }
    if (response.cards.length === 0) {
        status.textContent = "The AI couldn't make useful questions from these notes. Try writing fuller notes.";
        return;
    }

    status.textContent = `${response.cards.length} suggestion(s). Untick any you don't want, then save.`;

    const checkboxes = [];
    response.cards.forEach(card => {
        const row = document.createElement("label");
        row.style.cssText = "display:flex; gap:8px; padding:8px; margin-bottom:6px; background:#333; border-radius:6px; cursor:pointer;";

        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        checkboxes.push({ check, card });

        const textWrap = document.createElement("div");
        textWrap.style.cssText = "font-size:13px;";
        const q = document.createElement("div");
        q.style.cssText = "margin-bottom:4px;";
        q.textContent = (card.timestamp ? `[${card.timestamp}] ` : "") + "Q: " + card.question;
        const a = document.createElement("div");
        a.style.cssText = "color:#aaa;";
        a.textContent = "A: " + card.answer;
        textWrap.appendChild(q);
        textWrap.appendChild(a);

        row.appendChild(check);
        row.appendChild(textWrap);
        panel.insertBefore(row, closeBtn);
    });

    const saveBtn = document.createElement("button");
    saveBtn.textContent = "Save selected flashcards";
    saveBtn.style.cssText = "width:100%; padding:8px; margin-top:6px; cursor:pointer;" + "background:#339; color:#fff; border:none; border-radius:4px;";
    saveBtn.addEventListener("click", async () => {
        const chosen = checkboxes.filter(c => c.check.checked).map(c => c.card);
        for (const card of chosen) {
            await saveFlashcard(card.question, card.answer, getVideoId(), card.noteId, "ai");
        }
        overlay.remove();
        renderNotes();
        alert(`Saved ${chosen.length} of ${checkboxes.length} AI flashcards.`);
    });
    panel.insertBefore(saveBtn, closeBtn);
}
