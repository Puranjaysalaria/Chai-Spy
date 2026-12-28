// Per-player projection of the server state. This is the only path by which state
// reaches a client, so secrecy rules live here:
//  - the secret word goes only to insiders (and to everyone once the game is over)
//  - the impostor's identity stays hidden until they are caught or the game ends
//  - votes are secret; only "has voted" is visible
//  - guess options go only to the impostor

import { canBet, gameOf } from "./engine";
import { canPredict, qualifiersPerTable } from "./tournament";
import type { GameView, TournamentView, View } from "./protocol";
import type { EventState, Game } from "./types";

function gameView(game: Game, meId: string | null): GameView {
  const over = game.phase === "over";
  const seated = meId !== null && game.seats.includes(meId);
  const dealt = game.impostorId !== null;
  const myRole = seated && dealt ? (meId === game.impostorId ? "impostor" : "insider") : null;
  const impostorKnown =
    over || game.phase === "guess" || (game.phase === "reveal" && game.reveal?.kind === "impostor");

  return {
    id: game.id,
    kind: game.kind,
    tableId: game.tableId,
    phase: game.phase,
    deadline: game.deadline,
    seats: game.seats,
    category: game.category,
    word: over || myRole === "insider" ? game.word : null,
    myRole,
    impostorId: impostorKnown ? game.impostorId : null,
    chitsTaken: game.chits.map((c) => c !== null),
    myChit: meId ? (game.chits.indexOf(meId) >= 0 ? game.chits.indexOf(meId) : null) : null,
    round: game.round,
    alive: game.alive,
    turnOrder: game.turnOrder,
    turnIndex: game.turnIndex,
    clues: game.clues,
    ready: game.ready,
    voted: Object.keys(game.votes),
    myVote: meId ? (game.votes[meId] ?? null) : null,
    reveal: game.reveal,
    tieStreak: game.tieStreak,
    out: game.out,
    gone: game.gone,
    canBet: meId ? canBet(game, meId) : false,
    myBet: meId ? (game.bets[meId] ?? null) : null,
    guessOptions: myRole === "impostor" && game.phase === "guess" ? game.guessOptions : [],
    guess: over ? game.guess : null,
    winner: game.winner,
    endReason: game.endReason,
    points: game.points,
    bets: over ? game.bets : null,
  };
}

export function viewFor(state: EventState, meId: string | null, now: number): View {
  const mine = meId ? gameOf(state, meId) : null;
  const watched = mine ?? state.games.F ?? Object.values(state.games)[0] ?? null;
  return {
    now,
    code: state.code,
    meId,
    hostId: state.hostId,
    settings: state.settings,
    mode: state.mode,
    players: state.order.map((id) => {
      const p = state.players[id];
      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        connected: p.connected,
        left: p.left,
        score: p.score,
        stats: p.stats,
      };
    }),
    game: watched ? gameView(watched, meId) : null,
    watching: !!watched && !mine,
    gamesPlayed: state.history.length,
    tournament: tournamentView(state, meId),
  };
}

function tournamentView(state: EventState, meId: string | null): TournamentView | null {
  const t = state.tournament;
  if (!t) return null;
  const done = t.stage === "done";
  return {
    stage: t.stage,
    gamesPerTable: t.gamesPerTable,
    deadline: t.deadline,
    tables: t.tables.map((x) => ({
      id: x.id,
      players: x.players,
      gamesPlayed: x.gamesPlayed,
      done: x.done,
      phase: state.games[x.id]?.phase ?? null,
    })),
    tablePoints: t.tablePoints,
    myTableId: meId ? (t.tables.find((x) => x.players.includes(meId))?.id ?? null) : null,
    finalists: t.finalists,
    byDraw: t.byDraw,
    qualifiersPerTable: qualifiersPerTable(t.tables.length),
    canPredict: meId ? canPredict(state, meId) : false,
    myPrediction: meId ? (t.predictions[meId] ?? null) : null,
    predictionsIn: Object.keys(t.predictions).length,
    predictions: done ? t.predictions : null,
    crowd: t.crowd,
    standings: t.standings,
  };
}
