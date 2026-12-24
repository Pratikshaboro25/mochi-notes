const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/gamification.js");
const at = (s) => new Date(s).getTime();

test("short notes earn nothing and note XP stops at the daily cap", () => {
    const now = at("2026-12-10T10:00:00");
    let pet = G.emptyPet();
    assert.equal(G.noteXp("ok", pet, now).xp, 0);
    for (let i = 0; i < 7; i++) {
        const { xp } = G.noteXp("a proper note here", pet, now);
        pet = G.award(pet, xp, now, "note").pet;
    }
    assert.equal(pet.xp, G.RULES.noteXpDailyCap);
    assert.equal(G.noteXp("a proper note here", pet, at("2026-12-11T10:00:00")).xp, G.RULES.noteXp); // new day resets
});

test("only due reviews earn XP", () => {
    assert.equal(G.reviewXp({ due: true, result: "good" }), 2);
    assert.equal(G.reviewXp({ due: true, result: "again" }), 1);
    assert.equal(G.reviewXp({ due: false, result: "good" }), 0);
});

test("streak grows on consecutive days, resets after a gap, and zero XP doesn't count", () => {
    let pet = G.emptyPet();
    pet = G.award(pet, 1, at("2026-12-01T10:00:00")).pet;
    pet = G.award(pet, 1, at("2026-12-02T23:00:00")).pet;
    assert.equal(pet.streak, 2);
    assert.equal(G.award(pet, 0, at("2026-12-03T10:00:00")).pet.streak, 2);
    pet = G.award(pet, 1, at("2026-12-05T10:00:00")).pet;
    assert.equal(pet.streak, 1);
    assert.equal(G.currentStreak(pet, at("2026-12-07T10:00:00")), 0);
});

test("old day format from earlier versions still continues the streak", () => {
    const pet = { xp: 30, streak: 4, lastStudyDay: "2026-12-9" };
    assert.equal(G.award(pet, 1, at("2026-12-10T08:00:00")).pet.streak, 5);
});

test("growth stages and mood", () => {
    assert.equal(G.stageIndex(0), 0);
    assert.equal(G.stageIndex(150), 3);
    const r = G.award({ xp: 19 }, 2, at("2026-12-10T08:00:00"));
    assert.equal(r.grew, true);
    assert.equal(G.mood({ lastStudyDay: "2026-12-10" }, 3, at("2026-12-10T20:00:00")), "happy");
    assert.equal(G.mood({ lastStudyDay: "2026-12-01" }, 3, at("2026-12-10T20:00:00")), "sleepy");
    assert.equal(G.mood({ lastStudyDay: null }, 0, at("2026-12-10T20:00:00")), "calm");
});
