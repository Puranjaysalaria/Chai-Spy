import { describe, expect, it } from "vitest";
import { setConnected, tallyVotes } from "../shared/engine";
import { viewFor } from "../shared/view";
import { giveClues, insiders, setup, toClues, toVote, voteAll } from "./helpers";

describe("voting", () => {
  it("removes the unique top vote-getter", () => {
    const h = setup(5);
    const g = toClues(h);
    toVote(h);
    const [a, b, c, d] = insiders(g);
    voteAll(h, { [a]: b, [c]: b, [d]: b, [g.impostorId!]: a, [b]: a });
    expect(g.reveal).toMatchObject({ kind: "insider", removedId: b });
    expect(g.alive).not.toContain(b);
    expect(g.out).toEqual([b]);
  });

  it("a tie removes nobody", () => {
    const h = setup(4);
    const g = toClues(h);
    toVote(h);
    const [a, b, c] = insiders(g);
    voteAll(h, { [a]: b, [b]: a, [c]: g.impostorId!, [g.impostorId!]: c });
    expect(g.reveal?.kind).toBe("tie");
    expect(g.alive).toHaveLength(4);
    expect(g.tieStreak).toBe(1);
  });

  it("no votes at all counts as a tie", () => {
    const h = setup(4);
    const g = toClues(h);
    toVote(h);
    h.advance(30_000);
    expect(g.reveal).toMatchObject({ kind: "tie", votesCast: 0 });
  });

  it("resolves as soon as every connected alive player has voted", () => {
    const h = setup(4);
    const g = toClues(h);
    toVote(h);
    const [a, b, c] = insiders(g);
    setConnected(h.state, c, false, h.now);
    h.ok(a, { type: "vote", targetId: g.impostorId! });
    h.ok(b, { type: "vote", targetId: g.impostorId! });
    expect(g.phase).toBe("vote");
    h.ok(g.impostorId!, { type: "vote", targetId: a });
    expect(g.phase).toBe("reveal");
    expect(g.reveal?.kind).toBe("impostor");
  });

  it("keeps votes secret until resolved", () => {
    const h = setup(4);
    const g = toClues(h);
    toVote(h);
    const [a, b] = insiders(g);
    h.ok(a, { type: "vote", targetId: b });
    const v = viewFor(h.state, b, h.now).game!;
    expect(v.voted).toEqual([a]);
    expect(v.myVote).toBeNull();
    expect(JSON.stringify(v)).not.toContain(`"${a}":"${b}"`);
    expect(viewFor(h.state, a, h.now).game!.myVote).toBe(b);
  });

  it("rejects self votes, double votes and votes from removed players", () => {
    const h = setup(5);
    const g = toClues(h);
    toVote(h);
    const [a, b, c, d] = insiders(g);
    expect(h.act(a, { type: "vote", targetId: a })).toBeTruthy();
    h.ok(a, { type: "vote", targetId: b });
    expect(h.act(a, { type: "vote", targetId: c })).toBeTruthy();
    voteAll(h, { [c]: b, [d]: b });
    expect(g.out).toEqual([b]);
    h.advance(5_000); // reveal -> next round
    expect(g.phase).toBe("clues");
    expect(g.turnOrder).not.toContain(b);
  });

  it("discussion ends early when every connected alive player is ready to vote", () => {
    const h = setup(4);
    const g = toClues(h);
    giveClues(h);
    expect(g.phase).toBe("discuss");
    setConnected(h.state, g.alive[3], false, h.now);
    h.ok(g.alive[0], { type: "ready" });
    h.ok(g.alive[1], { type: "ready" });
    expect(g.phase).toBe("discuss");
    h.ok(g.alive[2], { type: "ready" });
    expect(g.phase).toBe("vote");
  });

  it("tallyVotes ignores votes for or from removed players", () => {
    const h = setup(5);
    const g = toClues(h);
    const [a, b, c] = insiders(g);
    g.votes = { [a]: b, [c]: b, [b]: a };
    g.alive = g.alive.filter((id) => id !== b);
    expect(tallyVotes(g)).toMatchObject({ top: null, cast: 0 });
  });
});
