// Mochi Notes demo: a simple sample-lecture "player" that stands in for YouTube.
// It gives the interface the same things YouTube does: a video id, title, current time and seeking.
(function () {
    window.MochiDemo = true;
    const LECTURES = {
        "demo-newton": {
            title: "Sample lecture: Newton's Laws of Motion", length: 720, slides: [
                [0, "Newton's Laws of Motion", "Why do things move the way they do?"],
                [40, "First law: inertia", "An object stays at rest or keeps moving in a straight line at constant speed unless a net external force acts on it."],
                [120, "Mass and inertia", "The first law is also called the law of inertia. Mass is the measure of inertia."],
                [200, "Second law", "F = ma. The same force gives a smaller mass a bigger acceleration."],
                [300, "Third law", "Forces come in equal and opposite pairs that act on different bodies."],
                [390, "Momentum", "p = mv. Total momentum stays the same when no external force acts."],
                [480, "Impulse", "Impulse = force × time = change in momentum."],
                [580, "Friction", "Friction acts opposite to the direction of motion."],
                [660, "Recap", "Inertia, F = ma, action–reaction pairs, momentum."]
            ]
        },
        "demo-cells": {
            title: "Sample lecture: Cell Organelles", length: 420, slides: [
                [0, "Cell Organelles", "The parts of a cell and what they do."],
                [70, "Mitochondria", "Make ATP through cellular respiration."],
                [180, "Ribosomes", "Site of protein synthesis, free in the cytoplasm or on rough ER."],
                [270, "Lysosomes", "Contain digestive enzymes and break down waste."]
            ]
        }
    };
    let videoId = "demo-newton";
    let time = 0;
    let playing = false;
    let timer = null;
    const navListeners = [];
    const $ = id => document.getElementById(id);
    const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

    function draw() {
        const lecture = LECTURES[videoId];
        const slide = lecture.slides.filter(([at]) => at <= time).pop();
        $("slideKicker").textContent = lecture.title.replace("Sample lecture: ", "Sample lecture · ");
        $("slideTitle").textContent = slide[1];
        $("slideText").textContent = slide[2];
        $("seek").max = lecture.length;
        $("seek").value = Math.floor(time);
        $("clock").textContent = `${fmt(time)} / ${fmt(lecture.length)}`;
        $("playBtn").textContent = playing ? "❚❚" : "▶";
        $("playBtn").setAttribute("aria-label", playing ? "Pause" : "Play");
    }
    function setPlaying(on) {
        playing = on;
        clearInterval(timer);
        if (on) timer = setInterval(() => {
            time = Math.min(time + 1, LECTURES[videoId].length);
            if (time >= LECTURES[videoId].length) setPlaying(false);
            draw();
        }, 1000);
        draw();
    }
    function switchVideo(id) {
        if (!LECTURES[id]) return;
        videoId = id;
        time = 0;
        setPlaying(false);
        document.querySelectorAll(".picker button").forEach(b => b.classList.toggle("active", b.dataset.video === id));
        navListeners.forEach(fn => fn());
    }

    window.MochiHost = {
        kind: "demo",
        getVideoId: () => videoId,
        getVideoTitle: () => LECTURES[videoId].title,
        isVideoPage: () => true,
        hasPlayer: () => true,
        getCurrentTime: () => time,
        seekTo(seconds) { time = Math.max(0, Math.min(seconds, LECTURES[videoId].length)); draw(); },
        openVideoAt(id, seconds) { switchVideo(id); this.seekTo(seconds); },
        onNavigate: fn => navListeners.push(fn)
    };

    document.addEventListener("DOMContentLoaded", () => {
        $("playBtn").addEventListener("click", () => setPlaying(!playing));
        $("seek").addEventListener("input", e => { time = Number(e.target.value); draw(); });
        document.querySelectorAll(".picker button").forEach(b => b.addEventListener("click", () => switchVideo(b.dataset.video)));
        $("resetDemo").addEventListener("click", () => window.MochiDemoReset());
        draw();
    });
})();
