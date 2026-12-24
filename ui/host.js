// Mochi Notes: connection between the interface and the page it runs on.
// On YouTube it reads the <video> element and the URL. The browser demo (demo/index.html)
// defines its own MochiHost before this file loads, with a sample lecture player instead.
(function () {
    if (window.MochiHost) return;

    function videoEl() {
        return document.querySelector("video.html5-main-video") || document.querySelector("video");
    }

    window.MochiHost = {
        kind: "youtube",
        getVideoId() {
            return new URLSearchParams(location.search).get("v");
        },
        getVideoTitle() {
            const heading = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string");
            const raw = (heading && heading.textContent.trim()) || document.title || "Untitled video";
            return raw.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "");
        },
        isVideoPage() {
            return location.pathname === "/watch" && Boolean(this.getVideoId());
        },
        hasPlayer() {
            return Boolean(videoEl());
        },
        getCurrentTime() {
            const v = videoEl();
            return v ? v.currentTime : 0;
        },
        seekTo(seconds) {
            const v = videoEl();
            if (v) v.currentTime = seconds;
        },
        openVideoAt(videoId, seconds) {
            window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(seconds)}s`, "_blank", "noopener");
        },
        // YouTube is a single-page app: moving to another video doesn't reload the page.
        onNavigate(callback) {
            document.addEventListener("yt-navigate-finish", callback);
        }
    };
})();
