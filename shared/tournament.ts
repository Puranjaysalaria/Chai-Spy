// Tournament for 9+ players: balanced tables play 3 games each, the best reach a final,
// everyone else watches the final and predicts the impostor.

import { MAX_TABLE, MIN_PLAYERS, createGame, isPresent, shuffle } from "./engine";
import type { EventState, Game, Rng, Tournament } from "./types";

export const GAMES_PER_TABLE = 3;
export const MAX_FINALISTS = 8;
export const OVER_PAUSE_MS = 20_000; // between games at a table
export const QUALIFY_MS = 15_000; // finalists announced -> final starts
export const PODIUM_PAUSE_MS = 15_000; // final over -> podium

/**
 * Split players into ceil(n/8) tables whose sizes differ by at most one.
 * For n >= 9 every table has at least 4 players (smallest case: 9 -> 5 + 4).
 */
export function splitTables(players: string[], rng: Rng): string[][] {
  const count = Math.ceil(players.length / MAX_TABLE);
  const tables: string[][] = Array.from({ length: count }, () => []);
  shuffle(players, rng).forEach((id, i) => tables[i % count].push(id));
  return tables;
}

/** Top 2 per table reach the final, top 1 when there are more than 4 tables. */
export function qualifiersPerTable(tableCount: number): number {
  return tableCount > 4 ? 1 : 2;
}

function eligible(state: EventState, id: string, now: number): boolean {
  const p = state.players[id];
  return !!p && isPresent(p, now);
}

/** Higher table points first; ties broken by the hidden random draw. */
function rank(t: Tournament) {
  return (a: string, b: string) => (t.tablePoints[b] ?? 0) - (t.tablePoints[a] ?? 0) || t.draw[b] - t.draw[a];
}

/** Players in `picked` who beat an equally-scored player in `rest` only on the draw. */
function wonOnDraw(t: Tournament, picked: string[], rest: string[]): string[] {
  const pts = (id: string) => t.tablePoints[id] ?? 0;
  return picked.filter((id) => rest.some((r) => pts(r) === pts(id)));
}

export function pickFinalists(state: EventState, now: number): { finalists: string[]; byDraw: string[] } {
  const t = state.tournament!;
  const cmp = rank(t);
  const k = qualifiersPerTable(t.tables.length);
  let picks: string[] = [];
  const byDraw = new Set<string>();

  for (const table of t.tables) {
    const ranked = table.players.filter((id) => eligible(state, id, now)).sort(cmp);
    const top = ranked.slice(0, k);
    wonOnDraw(t, top, ranked.slice(k)).forEach((id) => byDraw.add(id));
    picks.push(...top);
  }

  if (picks.length > MAX_FINALISTS) {
    const ranked = picks.sort(cmp);
    picks = ranked.slice(0, MAX_FINALISTS);
    wonOnDraw(t, picks, ranked.slice(MAX_FINALISTS)).forEach((id) => byDraw.add(id));
  }

  if (picks.length < MIN_PLAYERS) {
    // Not enough qualifiers left (people went home): top up with the best of the rest.
    const rest = state.order.filter((id) => eligible(state, id, now) && !picks.includes(id)).sort(cmp);
    picks.push(...rest.slice(0, MIN_PLAYERS - picks.length));
  }

  const finalists = picks.sort(cmp);
  return { finalists, byDraw: finalists.filter((id) => byDraw.has(id)) };
}

export function startTournament(state: EventState, players: string[], now: number, rng: Rng): void {
  const tables = splitTables(players, rng).map((p, i) => ({ id: `T${i + 1}`, players: p, gamesPlayed: 0, done: false }));
  const draw: Record<string, number> = {};
  for (const id of players) draw[id] = rng();
  state.mode = "tournament";
  state.games = {};
  state.tournament = {
    stage: "tables",
    gamesPerTable: GAMES_PER_TABLE,
    tables,
    tablePoints: Object.fromEntries(players.map((id) => [id, 0])),
    draw,
    finalists: [],
    byDraw: [],
    deadline: null,
    predictions: {},
    crowd: {},
    standings: [],
  };
  for (const table of tables) createGame(state, table.id, table.players, now, rng, "table");
}

/** Called by endGame for every game. */
export function onGameEnd(state: EventState, game: Game, now: number): void {
  const t = state.tournament;
  if (!t || game.kind === "casual") return;

  if (game.kind === "table") {
    const table = t.tables.find((x) => x.id === game.tableId);
    if (!table) return;
    table.gamesPlayed += 1;
    for (const [id, n] of Object.entries(game.points)) t.tablePoints[id] = (t.tablePoints[id] ?? 0) + n;
    if (game.endReason === "cancelled" || table.gamesPlayed >= t.gamesPerTable) {
      table.done = true;
      maybeQualify(state, now);
    } else {
      game.deadline = now + OVER_PAUSE_MS;
    }
    return;
  }

  // The final
  for (const [watcher, suspect] of Object.entries(t.predictions)) {
    if (suspect === game.impostorId) t.crowd[watcher] = (t.crowd[watcher] ?? 0) + 1;
  }
  t.stage = "done";
  t.standings = computeStandings(state, game);
  t.deadline = now + PODIUM_PAUSE_MS;
}

function maybeQualify(state: EventState, now: number): void {
  const t = state.tournament!;
  if (t.stage !== "tables" || !t.tables.every((x) => x.done)) return;
  const { finalists, byDraw } = pickFinalists(state, now);
  t.finalists = finalists;
  t.byDraw = byDraw;
  t.stage = "qualify";
  t.deadline = now + QUALIFY_MS;
}

/** A table game's "over" pause ended: deal the next game, or mark the table done. */
export function advanceAfterOver(state: EventState, game: Game, now: number, rng: Rng): void {
  const t = state.tournament;
  if (!t || game.kind !== "table" || t.stage !== "tables") return;
  const table = t.tables.find((x) => x.id === game.tableId);
  if (!table || table.done) return;
  const available = table.players.filter((id) => eligible(state, id, now));
  if (available.length < MIN_PLAYERS) {
    table.done = true;
    maybeQualify(state, now);
    return;
  }
  createGame(state, table.id, available, now, rng, "table");
}

export function startFinal(state: EventState, now: number, rng: Rng): void {
  const t = state.tournament!;
  if (t.finalists.some((id) => !eligible(state, id, now))) {
    const { finalists, byDraw } = pickFinalists(state, now);
    t.finalists = finalists;
    t.byDraw = byDraw;
  }
  t.deadline = null;
  state.games = {};
  if (t.finalists.length < MIN_PLAYERS) {
    // Everyone went home: skip straight to the podium.
    t.stage = "done";
    t.standings = computeStandings(state, null);
    state.mode = "podium";
    return;
  }
  t.stage = "final";
  createGame(state, "F", t.finalists, now, rng, "final");
}

/** Returns true if it changed something. */
export function tickTournament(state: EventState, now: number, rng: Rng): boolean {
  const t = state.tournament;
  if (!t || t.deadline === null || t.deadline > now) return false;
  const at = t.deadline;
  if (t.stage === "qualify") {
    startFinal(state, at, rng);
    return true;
  }
  if (t.stage === "done") {
    t.deadline = null;
    state.mode = "podium";
    return true;
  }
  t.deadline = null;
  return true;
}

/** Watchers predict the final's impostor once, until the impostor is unmasked. */
export function canPredict(state: EventState, playerId: string): boolean {
  const t = state.tournament;
  const final = state.games.F;
  if (!t || t.stage !== "final" || !final || final.kind !== "final") return false;
  if (final.seats.includes(playerId) || playerId in t.predictions) return false;
  if (!state.players[playerId]) return false;
  if (final.phase === "over" || final.phase === "guess") return false;
  if (final.phase === "reveal" && final.reveal?.kind === "impostor") return false;
  return true;
}

/** Finalists first (final points, then table points, then draw), then everyone else. */
export function computeStandings(state: EventState, final: Game | null): string[] {
  const t = state.tournament!;
  const fp = (id: string) => final?.points[id] ?? 0;
  const tp = (id: string) => t.tablePoints[id] ?? 0;
  const dr = (id: string) => t.draw[id] ?? 0;
  const finalists = t.finalists.slice().sort((a, b) => fp(b) - fp(a) || tp(b) - tp(a) || dr(b) - dr(a));
  const others = Object.keys(t.tablePoints)
    .filter((id) => !t.finalists.includes(id))
    .sort((a, b) => tp(b) - tp(a) || dr(b) - dr(a));
  return [...finalists, ...others];
}
