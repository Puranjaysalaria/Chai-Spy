import { addPlayer, applyAction, createEvent, seededRng, tick } from "../shared/engine";
import type { Action } from "../shared/protocol";
import type { EventState, Game } from "../shared/types";

export const T0 = 1_000_000;

export interface Harness {
  state: EventState;
  ids: string[];
  now: number;
  rng: () => number;
  act(id: string, action: Action): string | null;
  ok(id: string, action: Action): void;
  advance(ms: number): void;
  game(): Game;
}

export function setup(n: number, seed = 1): Harness {
  const rng = seededRng(seed);
  const state = createEvent("TEST", T0);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = addPlayer(state, `P${i}`, i % 10, T0, rng);
    if ("error" in r) throw new Error(r.error);
    ids.push(r.player.id);
  }
  const h: Harness = {
    state,
    ids,
    now: T0,
    rng,
    act: (id, action) => applyAction(state, id, action, h.now, rng),
    ok: (id, action) => {
      const err = h.act(id, action);
      if (err) throw new Error(`${action.type}: ${err}`);
    },
    advance: (ms) => {
      h.now += ms;
      tick(state, h.now, rng);
    },
    game: () => Object.values(state.games)[0],
  };
  return h;
}

/** Start a game and deal roles by having every seat pick a chit. */
export function startAndDeal(h: Harness): Game {
  h.ok(h.ids[0], { type: "start" });
  const g = h.game();
  g.seats.forEach((id, i) => h.ok(id, { type: "pickChit", index: i }));
  return g;
}

/** Deal, everyone ready -> first clue round. */
export function toClues(h: Harness): Game {
  const g = startAndDeal(h);
  for (const id of g.seats) h.ok(id, { type: "ready" });
  return g;
}

/** Everyone in the turn order gives a clue. */
export function giveClues(h: Harness): void {
  const g = h.game();
  while (g.phase === "clues") h.ok(g.turnOrder[g.turnIndex], { type: "clue", text: `clue ${g.round} ${g.turnIndex}` });
}

export function toVote(h: Harness): Game {
  const g = h.game();
  if (g.phase === "clues") giveClues(h);
  h.ok(h.state.hostId!, { type: "skipDiscussion" });
  return g;
}

/** Cast votes: map voter -> target. Remaining alive players vote for `rest` if given. */
export function voteAll(h: Harness, votes: Record<string, string>): void {
  const g = h.game();
  for (const [voter, target] of Object.entries(votes)) h.ok(voter, { type: "vote", targetId: target });
  if (g.phase === "vote") h.advance(30_000);
}

export function insiders(g: Game): string[] {
  return g.seats.filter((id) => id !== g.impostorId);
}
