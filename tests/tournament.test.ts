import { describe, expect, it } from "vitest";
import { addPlayer, applyAction, nextDeadline, seededRng, setConnected, tick } from "../shared/engine";
import {
  GAMES_PER_TABLE,
  MAX_FINALISTS,
  OVER_PAUSE_MS,
  pickFinalists,
  qualifiersPerTable,
  splitTables,
} from "../shared/tournament";
import type { EventState, Game } from "../shared/types";
import { viewFor } from "../shared/view";
import { type Harness, setup } from "./helpers";

/** Play every running game one sensible action at a time; jump the clock when nobody can act. */
function autoplay(h: Harness, until: (s: EventState) => boolean, maxSteps = 200_000) {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(h.rng() * xs.length)];
  for (let step = 0; step < maxSteps && !until(h.state); step++) {
    let acted = false;
    for (const g of Object.values(h.state.games)) {
      if (actOnce(h, g, pick)) {
        acted = true;
        break;
      }
    }
    if (!acted) {
      const t = nextDeadline(h.state);
      if (t === null) throw new Error(`stuck: mode ${h.state.mode}, stage ${h.state.tournament?.stage}`);
      h.now = Math.max(h.now, t);
      tick(h.state, h.now, h.rng);
    }
  }
  if (!until(h.state)) throw new Error("autoplay did not finish");
}

function actOnce(h: Harness, g: Game, pick: <T>(xs: T[]) => T): boolean {
  const live = (id: string) => h.state.players[id].connected;
  const t = h.state.tournament;
  // watchers predict during the final
  if (g.kind === "final" && t) {
    const watcher = h.state.order.find((id) => live(id) && !g.seats.includes(id) && !(id in t.predictions));
    if (watcher && !h.act(watcher, { type: "predict", targetId: pick(g.seats) })) return true;
  }
  switch (g.phase) {
    case "chits": {
      const who = g.seats.find((id) => live(id) && !g.chits.includes(id));
      if (!who) return false;
      h.ok(who, { type: "pickChit", index: g.chits.indexOf(null) });
      return true;
    }
    case "peek":
    case "discuss": {
      const who = g.alive.find((id) => live(id) && !g.ready.includes(id));
      if (!who) return false;
      h.ok(who, { type: "ready" });
      return true;
    }
    case "clues": {
      const who = g.turnOrder[g.turnIndex];
      if (!live(who)) return false;
      h.ok(who, { type: "clue", text: `clue ${g.round} ${g.turnIndex}` });
      return true;
    }
    case "vote": {
      const who = g.alive.find((id) => live(id) && !(id in g.votes));
      if (!who) return false;
      h.ok(who, { type: "vote", targetId: pick(g.alive.filter((x) => x !== who)) });
      return true;
    }
    case "guess":
      if (!live(g.impostorId!)) return false;
      h.ok(g.impostorId!, { type: "guess", word: pick(g.guessOptions) });
      return true;
    default:
      return false;
  }
}

describe("table splitting", () => {
  it("makes ceil(n/8) balanced tables of 4-8 for every n from 9 to 200", () => {
    const rng = seededRng(7);
    for (let n = 9; n <= 200; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const tables = splitTables(ids, rng);
      const sizes = tables.map((t) => t.length);
      expect(tables).toHaveLength(Math.ceil(n / 8));
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(4);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(8);
      expect(new Set(tables.flat()).size).toBe(n);
    }
  });

  it("9 players -> 5 + 4; 60 players -> 8 tables of 7-8", () => {
    const rng = seededRng(1);
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
    expect(splitTables(ids(9), rng).map((t) => t.length).sort()).toEqual([4, 5]);
    const sixty = splitTables(ids(60), rng).map((t) => t.length);
    expect(sixty).toHaveLength(8);
    expect(sixty.every((s) => s === 7 || s === 8)).toBe(true);
  });

  it("shuffles who sits where", () => {
    const ids = Array.from({ length: 16 }, (_, i) => `p${i}`);
    const a = splitTables(ids, seededRng(1))[0].join();
    const b = splitTables(ids, seededRng(2))[0].join();
    expect(a).not.toBe(b);
  });
});

describe("qualifying", () => {
  /** A tournament state with given tables and points, for pickFinalists. */
  function fake(tableSizes: number[], points: (id: string) => number, draw: (id: string) => number = () => 0.5) {
    const h = setup(tableSizes.reduce((a, b) => a + b, 0));
    let i = 0;
    const tables = tableSizes.map((size, t) => ({
      id: `T${t + 1}`,
      players: h.ids.slice(i, (i += size)),
      gamesPlayed: 3,
      done: true,
    }));
    h.state.tournament = {
      stage: "tables",
      gamesPerTable: 3,
      tables,
      tablePoints: Object.fromEntries(h.ids.map((id) => [id, points(id)])),
      draw: Object.fromEntries(h.ids.map((id) => [id, draw(id)])),
      finalists: [],
      byDraw: [],
      deadline: null,
      predictions: {},
      crowd: {},
      standings: [],
    };
    return h;
  }

  it("takes the top 2 per table with up to 4 tables", () => {
    expect(qualifiersPerTable(2)).toBe(2);
    expect(qualifiersPerTable(4)).toBe(2);
    const h = fake([5, 5, 5], () => 0);
    // distinct points, scrambled across seats
    h.ids.forEach((id, i) => (h.state.tournament!.tablePoints[id] = (i * 7) % 15));
    const h0 = (id: string) => h.state.tournament!.tablePoints[id];
    const { finalists } = pickFinalists(h.state, h.now);
    expect(finalists).toHaveLength(6);
    for (const table of h.state.tournament!.tables) {
      const best = table.players.slice().sort((a, b) => h0(b) - h0(a)).slice(0, 2);
      for (const id of best) expect(finalists).toContain(id);
    }
  });

  it("takes the top 1 per table with more than 4 tables", () => {
    expect(qualifiersPerTable(5)).toBe(1);
    const h = fake([5, 5, 5, 5, 5], () => 0);
    expect(pickFinalists(h.state, h.now).finalists).toHaveLength(5);
  });

  it("never has more than 8 finalists", () => {
    const h = fake(Array(12).fill(6), () => 0);
    const { finalists } = pickFinalists(h.state, h.now);
    expect(finalists).toHaveLength(MAX_FINALISTS);
    expect(new Set(finalists.map((id) => h.state.tournament!.tables.find((t) => t.players.includes(id))!.id)).size).toBe(8);
  });

  it("breaks ties with the random draw and says so", () => {
    const h = fake([4, 4], () => 3, () => 0); // everyone tied on points
    const [a, b, c, d] = h.state.tournament!.tables[0].players;
    Object.assign(h.state.tournament!.draw, { [a]: 0.1, [b]: 0.9, [c]: 0.5, [d]: 0.7 });
    const { finalists, byDraw } = pickFinalists(h.state, h.now);
    expect(finalists).toContain(b);
    expect(finalists).toContain(d);
    expect(finalists).not.toContain(a);
    expect(byDraw).toEqual(expect.arrayContaining([b, d]));
  });

  it("points beat the draw", () => {
    const h = fake([4, 4], () => 0, () => 0.9);
    const [a, b] = h.state.tournament!.tables[0].players;
    h.state.tournament!.tablePoints[a] = 6;
    h.state.tournament!.tablePoints[b] = 4;
    h.state.tournament!.draw[a] = 0.01;
    const { finalists, byDraw } = pickFinalists(h.state, h.now);
    expect(finalists.slice(0, 2)).toEqual([a, b]);
    expect(byDraw).not.toContain(a);
    expect(byDraw).not.toContain(b);
  });

  it("skips qualifiers who have left", () => {
    const h = fake([4, 4], () => 0);
    const [a, b, c] = h.state.tournament!.tables[0].players;
    h.state.tournament!.tablePoints[a] = 9;
    h.state.players[a].left = true;
    h.state.tournament!.tablePoints[b] = 5;
    h.state.tournament!.tablePoints[c] = 4;
    const { finalists } = pickFinalists(h.state, h.now);
    expect(finalists).not.toContain(a);
    expect(finalists).toEqual(expect.arrayContaining([b, c]));
  });
});

describe("full tournament", () => {
  for (const n of [9, 20, 33, 60]) {
    it(`runs ${n} players from lobby to podium`, () => {
      const h = setup(n, n);
      h.ok(h.ids[0], { type: "start" });
      expect(h.state.mode).toBe("tournament");
      const t = h.state.tournament!;
      expect(t.tables).toHaveLength(Math.ceil(n / 8));
      autoplay(h, (s) => s.mode === "podium");

      // every table played its 3 games, all finished properly
      for (const table of t.tables) {
        const games = h.state.history.filter((g) => g.tableId === table.id);
        expect(games).toHaveLength(GAMES_PER_TABLE);
        for (const g of games) expect(g.winner).not.toBeNull();
      }
      // the final
      const k = qualifiersPerTable(t.tables.length);
      expect(t.finalists).toHaveLength(Math.min(MAX_FINALISTS, t.tables.length * k));
      const final = h.state.history.find((g) => g.tableId === "F")!;
      expect(final).toBeTruthy();
      expect(t.finalists).toContain(final.impostorId);
      // watchers predicted, crowd points match correct predictions
      const watchers = h.ids.filter((id) => !t.finalists.includes(id));
      expect(Object.keys(t.predictions).sort()).toEqual(watchers.sort());
      for (const w of watchers) expect(t.crowd[w] ?? 0).toBe(t.predictions[w] === final.impostorId ? 1 : 0);
      // standings: everyone once, finalists first
      expect(t.standings).toHaveLength(n);
      expect(new Set(t.standings).size).toBe(n);
      expect(t.standings.slice(0, t.finalists.length).sort()).toEqual(t.finalists.slice().sort());
      // total score = table points + final points
      for (const id of h.ids) expect(h.state.players[id].score).toBe(t.tablePoints[id] + (final.points[id] ?? 0));
    });
  }

  it("runs the tables in parallel", () => {
    const h = setup(16, 3);
    h.ok(h.ids[0], { type: "start" });
    expect(Object.keys(h.state.games).sort()).toEqual(["T1", "T2"]);
    for (const g of Object.values(h.state.games)) expect(g.kind).toBe("table");
  });

  it("starts a table's next game after the pause, or when everyone taps ready", () => {
    const h = setup(9, 4);
    h.ok(h.ids[0], { type: "start" });
    const t1 = () => h.state.games.T1;
    autoplay(h, () => t1().phase === "over");
    const first = t1().id;
    expect(t1().deadline).toBe(h.now + OVER_PAUSE_MS);
    for (const id of t1().seats.slice(0, -1)) h.ok(id, { type: "ready" });
    expect(t1().id).toBe(first);
    h.ok(t1().seats.at(-1)!, { type: "ready" });
    expect(t1().id).not.toBe(first);
    expect(t1().phase).toBe("chits");
  });

  it("late joiners watch and are never seated in the tournament", () => {
    const h = setup(10, 5);
    h.ok(h.ids[0], { type: "start" });
    const late = addPlayer(h.state, "Late", 2, h.now, h.rng);
    if ("error" in late) throw new Error();
    const v = viewFor(h.state, late.player.id, h.now);
    expect(v.watching).toBe(true);
    expect(v.game?.word).toBeNull();
    autoplay(h, (s) => s.mode === "podium");
    expect(h.state.history.every((g) => !h.state.games[g.tableId]?.seats.includes(late.player.id))).toBe(true);
    expect(h.state.tournament!.finalists).not.toContain(late.player.id);
  });

  it("a table that drops below 4 players finishes early", () => {
    const h = setup(9, 6);
    h.ok(h.ids[0], { type: "start" });
    const t = h.state.tournament!;
    const small = t.tables.find((x) => x.players.length === 4)!;
    autoplay(h, () => h.state.games[small.id].phase === "over");
    const leaver = small.players.find((id) => id !== h.state.hostId)!;
    applyAction(h.state, leaver, { type: "leave" }, h.now, h.rng);
    setConnected(h.state, leaver, false, h.now);
    h.advance(OVER_PAUSE_MS);
    expect(small.done).toBe(true);
    expect(small.gamesPlayed).toBe(1);
    autoplay(h, (s) => s.mode === "podium");
    expect(t.finalists).not.toContain(leaver);
  });

  it("finalists can't predict; watchers predict once until the impostor is unmasked", () => {
    const h = setup(12, 8);
    h.ok(h.ids[0], { type: "start" });
    autoplay(h, (s) => s.tournament!.stage === "qualify");
    h.ok(h.state.hostId!, { type: "startFinal" });
    const t = h.state.tournament!;
    const final = h.state.games.F;
    expect(final.kind).toBe("final");
    const finalist = t.finalists[0];
    const watcher = h.ids.find((id) => !t.finalists.includes(id))!;
    expect(h.act(finalist, { type: "predict", targetId: t.finalists[1] })).toBeTruthy();
    expect(h.act(watcher, { type: "predict", targetId: watcher })).toBeTruthy(); // not a finalist
    h.ok(watcher, { type: "predict", targetId: t.finalists[1] });
    expect(h.act(watcher, { type: "predict", targetId: t.finalists[2] })).toBeTruthy();
    const v = viewFor(h.state, watcher, h.now);
    expect(v.watching).toBe(true);
    expect(v.game?.id).toBe(final.id);
    expect(v.tournament?.myPrediction).toBe(t.finalists[1]);
    expect(v.tournament?.predictions).toBeNull(); // secret until the end
  });

  it("goes to the podium by itself after the final", () => {
    const h = setup(9, 9);
    h.ok(h.ids[0], { type: "start" });
    autoplay(h, (s) => s.tournament!.stage === "done");
    expect(h.state.mode).toBe("tournament");
    h.advance(15_000);
    expect(h.state.mode).toBe("podium");
  });
});
