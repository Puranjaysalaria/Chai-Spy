import type { PlayerStats } from "./types";

export interface Ranked {
  id: string;
  score: number;
  stats: PlayerStats;
}

export interface Title {
  key: string;
  title: string;
  blurb: string;
  playerId: string;
}

interface TitleRule {
  key: string;
  title: string;
  blurb: string;
  value: (s: PlayerStats) => number;
}

const RULES: TitleRule[] = [
  { key: "disguise", title: "Master of Disguise", blurb: "Won the most games as the impostor", value: (s) => s.impostorWins },
  { key: "detective", title: "Sharp Detective", blurb: "Voted for the impostor the most", value: (s) => s.votesOnImpostor },
  { key: "punter", title: "Lucky Punter", blurb: "Most correct bets from the sidelines", value: (s) => s.correctBets },
  { key: "teamplayer", title: "Team Player", blurb: "Most wins as an insider", value: (s) => s.insiderWins },
  { key: "suspect", title: "Usual Suspect", blurb: "Voted out the most (sorry!)", value: (s) => s.timesVotedOut },
];

/**
 * One title per rule, at most one title per player so awards spread around.
 * Best value wins (needs >= 1); ties go to the higher score, then list order.
 */
export function computeTitles(players: Ranked[]): Title[] {
  const titles: Title[] = [];
  const awarded = new Set<string>();
  for (const rule of RULES) {
    let best: Ranked | null = null;
    for (const p of players) {
      if (awarded.has(p.id)) continue;
      const v = rule.value(p.stats);
      if (v < 1) continue;
      if (!best || v > rule.value(best.stats) || (v === rule.value(best.stats) && p.score > best.score)) best = p;
    }
    if (best) {
      awarded.add(best.id);
      titles.push({ key: rule.key, title: rule.title, blurb: rule.blurb, playerId: best.id });
    }
  }
  return titles;
}

/** Standard competition ranking: 1, 2, 2, 4. */
export function rankByScore<T extends { score: number }>(players: T[]): (T & { rank: number })[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((p, i) => {
    if (i === 0 || sorted[i - 1].score !== p.score) rank = i + 1;
    return { ...p, rank };
  });
}
