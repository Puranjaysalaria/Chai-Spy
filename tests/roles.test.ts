import { describe, expect, it } from "vitest";
import { CHIT_MS, addPlayer, checkClue, setConnected } from "../shared/engine";
import { viewFor } from "../shared/view";
import { giveClues, insiders, setup, startAndDeal, toClues, toVote, voteAll } from "./helpers";

describe("roles", () => {
  it("deals exactly one impostor: whoever took the impostor chit", () => {
    const h = setup(6);
    const g = startAndDeal(h);
    expect(g.phase).toBe("peek");
    expect(g.impostorId).toBe(g.chits[g.impostorChit]);
    expect(insiders(g)).toHaveLength(5);
  });

  it("spreads the impostor role across all seats", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const h = setup(5, seed);
      const g = startAndDeal(h);
      seen.add(g.seats.indexOf(g.impostorId!));
    }
    expect(seen.size).toBe(5);
  });

  it("auto-assigns chits nobody picked when the chit timer runs out", () => {
    const h = setup(4);
    h.ok(h.ids[0], { type: "start" });
    h.ok(h.ids[1], { type: "pickChit", index: 2 });
    h.advance(CHIT_MS);
    const g = h.game();
    expect(g.phase).toBe("peek");
    expect(g.chits[2]).toBe(h.ids[1]);
    expect(new Set(g.chits).size).toBe(4);
    expect(g.impostorId).not.toBeNull();
  });

  it("rejects taking a taken chit or a second chit", () => {
    const h = setup(4);
    h.ok(h.ids[0], { type: "start" });
    h.ok(h.ids[0], { type: "pickChit", index: 0 });
    expect(h.act(h.ids[1], { type: "pickChit", index: 0 })).toBeTruthy();
    expect(h.act(h.ids[0], { type: "pickChit", index: 1 })).toBeTruthy();
  });

  it("never sends the secret word to the impostor or to watchers before the game ends", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const h = setup(5, seed);
      h.ok(h.ids[0], { type: "start" });
      // a late joiner watches
      const late = addPlayer(h.state, "Late", 3, h.now, h.rng);
      if ("error" in late) throw new Error();
      const g = h.game();
      const word = g.word.toLowerCase();
      const leaks = (id: string) => JSON.stringify(viewFor(h.state, id, h.now)).toLowerCase().includes(word);
      const check = () => {
        if (g.phase === "over") return;
        if (g.impostorId) expect(leaks(g.impostorId)).toBe(false);
        expect(leaks(late.player.id)).toBe(false);
        expect(leaks("nobody")).toBe(false);
      };
      g.seats.forEach((id, i) => h.ok(id, { type: "pickChit", index: i }));
      check();
      expect(leaks(insiders(g)[0])).toBe(true);
      for (const id of g.seats) h.ok(id, { type: "ready" });
      check();
      giveClues(h);
      check();
      toVote(h);
      check();
      // vote out the impostor -> guess phase: options include the word but go only to the impostor
      voteAll(h, Object.fromEntries(insiders(g).map((id) => [id, g.impostorId!])));
      check();
      h.advance(5_000);
      expect(g.phase).toBe("guess");
      expect(leaks(late.player.id)).toBe(false);
      expect(viewFor(h.state, g.impostorId!, h.now).game!.guessOptions).toHaveLength(6);
      expect(viewFor(h.state, insiders(g)[0], h.now).game!.guessOptions).toHaveLength(0);
    }
  });

  it("shows only the category to the impostor", () => {
    const h = setup(4);
    const g = startAndDeal(h);
    const v = viewFor(h.state, g.impostorId!, h.now).game!;
    expect(v.myRole).toBe("impostor");
    expect(v.word).toBeNull();
    expect(v.category).toBe(g.category);
    const iv = viewFor(h.state, insiders(g)[0], h.now).game!;
    expect(iv.myRole).toBe("insider");
    expect(iv.word).toBe(g.word);
  });
});

describe("turn order", () => {
  it("never lets the impostor start a round", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const h = setup(4 + (seed % 5), seed);
      const g = toClues(h);
      expect(g.turnOrder[0]).not.toBe(g.impostorId);
      expect(g.turnOrder).toHaveLength(g.alive.length);
    }
  });

  it("picks different starters across games", () => {
    const starters = new Set<number>();
    for (let seed = 1; seed <= 100; seed++) {
      const h = setup(6, seed);
      const g = toClues(h);
      starters.add(g.seats.indexOf(g.turnOrder[0]));
    }
    expect(starters.size).toBe(6);
  });

  it("only the current player may give a clue, and typed clues stay on the board", () => {
    const h = setup(4);
    const g = toClues(h);
    const notTurn = g.turnOrder[1];
    expect(h.act(notTurn, { type: "clue", text: "hi" })).toBe("It's not your turn.");
    h.ok(g.turnOrder[0], { type: "clue", text: "  warm   drink " });
    expect(g.clues[0]).toMatchObject({ playerId: g.turnOrder[0], text: "warm drink", passed: false });
    expect(g.turnIndex).toBe(1);
  });

  it("rejects a typed clue that contains the secret word", () => {
    const h = setup(4);
    const g = toClues(h);
    expect(h.act(g.turnOrder[0], { type: "clue", text: `my ${g.word}!` })).toMatch(/word/);
  });

  it("rejects a clue someone already gave, ignoring capitals, spaces and plurals", () => {
    const h = setup(5);
    const g = toClues(h);
    h.ok(g.turnOrder[0], { type: "clue", text: "Health" });
    expect(h.act(g.turnOrder[1], { type: "clue", text: "  health " })).toMatch(/already said/);
    expect(h.act(g.turnOrder[1], { type: "clue", text: "HEALTHS" })).toMatch(/already said/);
    h.ok(g.turnOrder[1], { type: "clue", text: "healthy" });
    expect(g.turnIndex).toBe(2);
  });

  it("keeps clues up to 40 characters (not the 16-character name limit)", () => {
    const h = setup(4);
    const g = toClues(h);
    h.ok(g.turnOrder[0], { type: "clue", text: "something you eat at breakfast" });
    expect(g.clues[0].text).toBe("something you eat at breakfast");
  });

  it("rejects a clue with no letters or numbers", () => {
    const h = setup(4);
    const g = toClues(h);
    expect(h.act(g.turnOrder[0], { type: "clue", text: "!!! ..." })).toMatch(/letters or numbers/);
  });

  it("locks the settings while a game is running", () => {
    const h = setup(4);
    toClues(h);
    expect(h.act(h.ids[0], { type: "setSettings", settings: { clueMode: "spoken" } })).toMatch(/between games/);
  });

  it("passes the turn when the clue timer runs out", () => {
    const h = setup(4);
    const g = toClues(h);
    h.advance(30_000);
    expect(g.clues[0]).toMatchObject({ playerId: g.turnOrder[0], text: null, passed: true });
    expect(g.turnIndex).toBe(1);
  });

  it("in spoken mode a clue is just 'I said it'", () => {
    const h = setup(4);
    h.ok(h.ids[0], { type: "setSettings", settings: { clueMode: "spoken" } });
    const g = toClues(h);
    h.ok(g.turnOrder[0], { type: "clue" });
    expect(g.clues[0]).toMatchObject({ text: null, passed: false });
  });

  it("moves to discussion after the last clue, then to voting when the timer ends", () => {
    const h = setup(4);
    const g = toClues(h);
    giveClues(h);
    expect(g.phase).toBe("discuss");
    h.advance(60_000);
    expect(g.phase).toBe("vote");
  });

  it("disconnected players don't block peek", () => {
    const h = setup(4);
    const g = startAndDeal(h);
    setConnected(h.state, g.seats[3], false, h.now);
    for (const id of g.seats.slice(0, 3)) h.ok(id, { type: "ready" });
    expect(g.phase).toBe("clues");
  });
});

describe("clue checks", () => {
  const word = (w: string, clue: string) => checkClue(clue, w, []);

  it("catches the word in disguise", () => {
    for (const [w, clue] of [
      ["Pineapple", "pine apple"],
      ["Pineapple", "p-i-n-e-a-p-p-l-e"],
      ["Mango", "two MANGOES please"],
      ["Coconut water", "coconutwater"],
      ["Chai", "Chai!"],
    ]) expect(word(w, clue), `${w} / ${clue}`).toMatch(/word itself/);
  });

  it("allows honest clues that only look similar", () => {
    for (const [w, clue] of [
      ["Chai", "chair"],
      ["Chai", "chain reaction"],
      ["Fog", "foggy glasses"],
      ["Chess", "chessboard"],
      ["Hot chocolate", "hot and sweet"],
      ["Rolling pin", "pin"],
    ]) expect(word(w, clue), `${w} / ${clue}`).toBeNull();
  });

  it("blocks the main parts of two-word words", () => {
    expect(word("Railway station", "station")).toMatch(/part of the secret word/);
    expect(word("Pressure cooker", "a cooker")).toMatch(/part of the secret word/);
    expect(word("Hot chocolate", "chocolate")).toMatch(/part of the secret word/);
  });

  it("checks repeats across rounds", () => {
    expect(checkClue("Sweet", "Mango", ["yellow", "sweet"])).toMatch(/already said/);
    expect(checkClue("sweet tooth", "Mango", ["yellow", "sweet"])).toBeNull();
  });
});
