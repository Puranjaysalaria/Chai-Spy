import { describe, expect, it } from "vitest";
import { computeTitles, rankByScore } from "../shared/titles";
import type { PlayerStats } from "../shared/types";

const stats = (s: Partial<PlayerStats>): PlayerStats => ({
  gamesPlayed: 3, impostorGames: 0, impostorWins: 0, insiderWins: 0, votesOnImpostor: 0, correctBets: 0, timesVotedOut: 0, ...s,
});

describe("titles", () => {
  it("gives each title to the best player, one title per player", () => {
    const t = computeTitles([
      { id: "a", score: 9, stats: stats({ impostorWins: 2, votesOnImpostor: 5 }) },
      { id: "b", score: 4, stats: stats({ votesOnImpostor: 3 }) },
      { id: "c", score: 1, stats: stats({ correctBets: 1 }) },
    ]);
    expect(t.map((x) => [x.title, x.playerId])).toEqual([
      ["Master of Disguise", "a"],
      ["Sharp Detective", "b"],
      ["Lucky Punter", "c"],
    ]);
  });

  it("skips titles nobody earned", () => {
    expect(computeTitles([{ id: "a", score: 0, stats: stats({}) }])).toEqual([]);
  });

  it("ranks with shared places for equal scores", () => {
    const r = rankByScore([{ score: 3 }, { score: 6 }, { score: 3 }, { score: 1 }]);
    expect(r.map((x) => [x.score, x.rank])).toEqual([[6, 1], [3, 2], [3, 2], [1, 4]]);
  });
});
