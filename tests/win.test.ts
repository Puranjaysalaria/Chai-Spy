import { describe, expect, it } from "vitest";
import { HOST_GRACE_MS, LEAVE_GRACE_MS, addPlayer, setConnected } from "../shared/engine";
import type { Game } from "../shared/types";
import { type Harness, giveClues, insiders, setup, toClues, toVote, voteAll } from "./helpers";

/** Run a full round in which everyone votes for `target`. */
function roundVotingOut(h: Harness, target: string) {
  const g = h.game();
  toVote(h);
  const votes: Record<string, string> = {};
  for (const id of g.alive) if (id !== target) votes[id] = target;
  voteAll(h, votes);
  h.advance(5_000); // finish the reveal
}

function roundTied(h: Harness) {
  const g = h.game();
  toVote(h);
  const [a, b] = g.alive;
  voteAll(h, { [a]: b, [b]: a });
  h.advance(5_000);
}

function catchImpostor(h: Harness): Game {
  const g = toClues(h);
  roundVotingOut(h, g.impostorId!);
  expect(g.phase).toBe("guess");
  return g;
}

describe("win rules and points", () => {
  it("a caught impostor who guesses the word steals the win (+4)", () => {
    const h = setup(5);
    const g = catchImpostor(h);
    h.ok(g.impostorId!, { type: "guess", word: g.word });
    expect(g).toMatchObject({ phase: "over", winner: "impostor", endReason: "guessed" });
    expect(g.points).toEqual({ [g.impostorId!]: 4 });
    expect(h.state.players[g.impostorId!].score).toBe(4);
  });

  it("a wrong guess means the insiders win, 2 each", () => {
    const h = setup(5);
    const g = catchImpostor(h);
    const wrong = g.guessOptions.find((w) => w !== g.word)!;
    expect(g.guessOptions).toHaveLength(6);
    expect(new Set(g.guessOptions).size).toBe(6);
    expect(g.guessOptions).toContain(g.word);
    h.ok(g.impostorId!, { type: "guess", word: wrong });
    expect(g).toMatchObject({ winner: "insiders", endReason: "caught" });
    for (const id of insiders(g)) expect(h.state.players[id].score).toBe(2);
    expect(h.state.players[g.impostorId!].score).toBe(0);
  });

  it("running out of guess time means the insiders win", () => {
    const h = setup(4);
    const g = catchImpostor(h);
    h.advance(20_000);
    expect(g).toMatchObject({ winner: "insiders", endReason: "caught" });
  });

  it("only the impostor can guess", () => {
    const h = setup(4);
    const g = catchImpostor(h);
    expect(h.act(insiders(g)[0], { type: "guess", word: g.word })).toBeTruthy();
  });

  it("the impostor wins when only 2 players remain", () => {
    const h = setup(4);
    const g = toClues(h);
    roundVotingOut(h, insiders(g)[0]);
    expect(g.phase).toBe("clues");
    giveClues(h);
    roundVotingOut(h, insiders(g)[1]);
    expect(g).toMatchObject({ phase: "over", winner: "impostor", endReason: "two-left" });
    expect(g.points[g.impostorId!]).toBe(4);
  });

  it("two tied votes in a row give the impostor the win", () => {
    const h = setup(5);
    const g = toClues(h);
    roundTied(h);
    expect(g.phase).toBe("clues");
    expect(g.round).toBe(2);
    giveClues(h);
    roundTied(h);
    expect(g).toMatchObject({ phase: "over", winner: "impostor", endReason: "two-ties" });
  });

  it("ties that are not consecutive don't end the game", () => {
    const h = setup(6);
    const g = toClues(h);
    roundTied(h);
    giveClues(h);
    roundVotingOut(h, insiders(g)[0]);
    expect(g.tieStreak).toBe(0);
    giveClues(h);
    roundTied(h);
    expect(g.phase).toBe("clues");
    expect(g.tieStreak).toBe(1);
  });

  it("voted-out insiders still share the team win", () => {
    const h = setup(5);
    const g = toClues(h);
    const victim = insiders(g)[0];
    roundVotingOut(h, victim);
    giveClues(h);
    roundVotingOut(h, g.impostorId!);
    h.advance(20_000);
    expect(g.winner).toBe("insiders");
    expect(g.points[victim]).toBe(2);
  });
});

describe("bets", () => {
  it("a removed player bets once; a correct bet is worth 1", () => {
    const h = setup(5);
    const g = toClues(h);
    const victim = insiders(g)[0];
    expect(h.act(victim, { type: "bet", targetId: g.impostorId! })).toBeTruthy(); // not out yet
    roundVotingOut(h, victim);
    h.ok(victim, { type: "bet", targetId: g.impostorId! });
    expect(h.act(victim, { type: "bet", targetId: insiders(g)[1] })).toBeTruthy();
    giveClues(h);
    roundVotingOut(h, g.impostorId!);
    h.ok(g.impostorId!, { type: "guess", word: g.word }); // impostor steals the win
    expect(g.points).toEqual({ [g.impostorId!]: 4, [victim]: 1 });
  });

  it("a wrong bet scores nothing and bets close once the impostor is unmasked", () => {
    const h = setup(5);
    const g = toClues(h);
    const [v1, v2, other] = insiders(g);
    roundVotingOut(h, v1);
    h.ok(v1, { type: "bet", targetId: other });
    giveClues(h);
    roundVotingOut(h, v2);
    giveClues(h);
    roundVotingOut(h, g.impostorId!); // guess phase
    expect(h.act(v2, { type: "bet", targetId: g.impostorId! })).toBeTruthy();
    h.advance(20_000);
    expect(g.points[v1]).toBe(2); // team win only
  });
});

describe("leaving and reconnecting", () => {
  it("the impostor leaving ends the game for the insiders", () => {
    const h = setup(5);
    const g = toClues(h);
    h.ok(g.impostorId!, { type: "leave" });
    expect(g).toMatchObject({ phase: "over", winner: "insiders", endReason: "impostor-left" });
  });

  it("an insider leaving down to 2 players gives the impostor the win", () => {
    const h = setup(4);
    const g = toClues(h);
    roundVotingOut(h, insiders(g)[0]);
    h.ok(insiders(g)[1], { type: "leave" });
    expect(g).toMatchObject({ winner: "impostor", endReason: "two-left" });
  });

  it("leaving on your turn passes the turn", () => {
    const h = setup(5);
    const g = toClues(h);
    const first = g.turnOrder[0];
    h.ok(first, { type: "leave" });
    expect(g.turnIndex).toBe(1);
    expect(g.alive).not.toContain(first);
  });

  it("a short disconnect keeps your seat; a long one removes you from the game", () => {
    const h = setup(5);
    const g = toClues(h);
    const p = insiders(g)[1];
    setConnected(h.state, p, false, h.now);
    h.advance(LEAVE_GRACE_MS - 1000);
    expect(g.alive).toContain(p);
    setConnected(h.state, p, true, h.now); // came back: same seat, same role
    h.advance(LEAVE_GRACE_MS);
    expect(g.alive).toContain(p);
    setConnected(h.state, p, false, h.now);
    h.advance(LEAVE_GRACE_MS);
    expect(g.alive).not.toContain(p);
    expect(g.gone).toContain(p);
  });

  it("leaving before roles are dealt re-deals the chits, or cancels below 4", () => {
    const h = setup(5);
    h.ok(h.ids[0], { type: "start" });
    h.ok(h.ids[1], { type: "pickChit", index: 0 });
    h.ok(h.ids[4], { type: "leave" });
    const g = h.game();
    expect(g.seats).toHaveLength(4);
    expect(g.chits).toEqual([null, null, null, null]);
    h.ok(h.ids[3], { type: "leave" });
    expect(g).toMatchObject({ phase: "over", endReason: "cancelled", points: {} });
  });

  it("hands the host role over after the host is gone for 30s", () => {
    const h = setup(4);
    const host = h.state.hostId!;
    setConnected(h.state, host, false, h.now);
    h.advance(HOST_GRACE_MS - 1);
    expect(h.state.hostId).toBe(host);
    h.advance(1);
    expect(h.state.hostId).toBe(h.ids[1]);
  });

  it("a leaving host hands over immediately", () => {
    const h = setup(4);
    h.ok(h.ids[0], { type: "leave" });
    expect(h.state.hostId).toBe(h.ids[1]);
  });

  it("late joiners watch until the next game, then get seated", () => {
    const h = setup(4);
    const g = toClues(h);
    const late = addPlayer(h.state, "Late", 1, h.now, h.rng);
    if ("error" in late) throw new Error();
    expect(g.seats).not.toContain(late.player.id);
    h.ok(g.impostorId!, { type: "leave" });
    setConnected(h.state, g.impostorId!, false, h.now);
    h.ok(h.state.hostId!, { type: "start" });
    expect(h.game().seats).toContain(late.player.id);
    expect(h.game().seats).not.toContain(g.impostorId);
  });

  it("a player who leaves mid-game and comes back watches the rest of it", () => {
    const h = setup(5);
    const g = toClues(h);
    const p = insiders(g)[0];
    h.ok(p, { type: "leave" });
    setConnected(h.state, p, false, h.now);
    setConnected(h.state, p, true, h.now + 1000);
    expect(h.state.players[p].left).toBe(false);
    expect(g.gone).toContain(p);
    expect(g.alive).not.toContain(p);
    expect(h.act(p, { type: "vote", targetId: g.impostorId! })).toBeTruthy();
  });

  it("keeps the score of a player who drops out", () => {
    const h = setup(4);
    const g = toClues(h);
    const p = insiders(g)[0];
    h.state.players[p].score = 7;
    h.ok(p, { type: "leave" });
    expect(h.state.players[p].score).toBe(7);
  });

  it("seats someone who is away for a few seconds when the game starts", () => {
    const h = setup(5);
    setConnected(h.state, h.ids[4], false, h.now);
    h.now += 10_000;
    h.ok(h.ids[0], { type: "start" });
    expect(h.game().seats).toContain(h.ids[4]);
  });

  it("does not seat someone who has been gone a while", () => {
    const h = setup(5);
    setConnected(h.state, h.ids[4], false, h.now);
    h.now += 60_000;
    h.ok(h.ids[0], { type: "start" });
    expect(h.game().seats).not.toContain(h.ids[4]);
  });

  it("removed players can't bet on someone who left the game", () => {
    const h = setup(6);
    const g = toClues(h);
    const [victim, leaver] = insiders(g);
    roundVotingOut(h, victim);
    h.ok(leaver, { type: "leave" });
    expect(h.act(victim, { type: "bet", targetId: leaver })).toMatch(/still in/);
    h.ok(victim, { type: "bet", targetId: g.impostorId! });
  });

  it("deduplicates names", () => {
    const h = setup(2);
    const a = addPlayer(h.state, "p0", 1, h.now, h.rng);
    const b = addPlayer(h.state, "P0", 1, h.now, h.rng);
    if ("error" in a || "error" in b) throw new Error();
    expect(a.player.name).toBe("p0 2");
    expect(b.player.name).toBe("P0 3");
  });

  it("start needs 4 to 8 players and only the host can start", () => {
    const h = setup(3);
    expect(h.act(h.ids[0], { type: "start" })).toMatch(/at least 4/);
    const h2 = setup(5);
    expect(h2.act(h2.ids[1], { type: "start" })).toMatch(/host/);
  });
});
