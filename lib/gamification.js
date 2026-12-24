// Mochi Notes: XP, growth stages and streaks
// Designed so the easy ways to "farm" points don't pay:
// - Notes earn XP only if they have at least 3 words, and only for the first 5 notes a day.
// - Reviews earn XP only for cards that were actually due; extra practice earns nothing.
// - Each card can be graded once per review session (the session moves on and never loops).
// - Making flashcards (by hand or with AI) earns nothing: remembering them is what counts.
// - The streak grows only on days with XP, so it needs real notes or due reviews.
(function (root) {
    const STAGES = [
        { minXp: 0, name: "tiny sprout" },
        { minXp: 20, name: "little sprout" },
        { minXp: 60, name: "leafy" },
        { minXp: 150, name: "budding" },
        { minXp: 300, name: "full bloom" }
    ];
    const RULES = { noteXp: 2, noteMinWords: 3, noteXpDailyCap: 10, reviewXp: 1, correctBonus: 1 };

    function dayKey(ms) {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function previousDayKey(ms) {
        const d = new Date(ms);
        d.setDate(d.getDate() - 1);
        return dayKey(d.getTime());
    }

    function emptyPet() {
        return { xp: 0, streak: 0, lastStudyDay: null, noteXpDay: null, noteXpToday: 0 };
    }

    // Older versions stored days as "2026-1-5"; treat those the same as "2026-01-05".
    function normaliseDay(key) {
        if (!key) return null;
        const m = String(key).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : key;
    }

    function stageIndex(xp) {
        let index = 0;
        STAGES.forEach((s, i) => { if (xp >= s.minXp) index = i; });
        return index;
    }

    function currentStreak(pet, now) {
        const last = normaliseDay(pet.lastStudyDay);
        return last === dayKey(now) || last === previousDayKey(now) ? (pet.streak || 0) : 0;
    }

    function noteXp(text, pet, now) {
        const words = (String(text || "").match(/[\p{L}\p{N}]+/gu) || []).length;
        if (words < RULES.noteMinWords) return { xp: 0, reason: "short" };
        const usedToday = pet.noteXpDay === dayKey(now) ? (pet.noteXpToday || 0) : 0;
        const xp = Math.max(0, Math.min(RULES.noteXp, RULES.noteXpDailyCap - usedToday));
        return { xp, reason: xp ? "ok" : "daily cap" };
    }

    function reviewXp(logEntry) {
        if (!logEntry.due) return 0;
        return RULES.reviewXp + (logEntry.result === "good" ? RULES.correctBonus : 0);
    }

    // Applies earned XP. Returns { pet, grew, stage } with a new pet object.
    function award(pet, amount, now, kind) {
        const p = { ...emptyPet(), ...pet };
        if (amount <= 0) return { pet: p, grew: false, stage: stageIndex(p.xp) };
        const today = dayKey(now);
        const before = stageIndex(p.xp);
        const last = normaliseDay(p.lastStudyDay);
        if (last !== today) {
            p.streak = last === previousDayKey(now) ? (p.streak || 0) + 1 : 1;
            p.lastStudyDay = today;
        }
        if (kind === "note") {
            p.noteXpToday = (p.noteXpDay === today ? p.noteXpToday || 0 : 0) + amount;
            p.noteXpDay = today;
        }
        p.xp = (p.xp || 0) + amount;
        const after = stageIndex(p.xp);
        return { pet: p, grew: after > before, stage: after };
    }

    function mood(pet, dueCount, now) {
        if (normaliseDay(pet.lastStudyDay) === dayKey(now)) return "happy";
        if (dueCount > 0) return "sleepy";
        return "calm";
    }

    const api = { STAGES, RULES, dayKey, previousDayKey, emptyPet, normaliseDay, stageIndex, currentStreak, noteXp, reviewXp, award, mood };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.MochiGame = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
