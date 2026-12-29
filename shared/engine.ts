// Pure game engine. No I/O, no clocks, no Math.random: callers pass `now` and `rng`.
// All functions mutate the given EventState in place and return an error string or null.

import type { Action } from "./protocol";
import type { EventState, Game, GameKind, Player, Rng, Settings, Winner, EndReason } from "./types";
import { advanceAfterOver, canPredict, onGameEnd, startFinal, startTournament, tickTournament } from "./tournament";
import { WORDS, WORD_LIST } from "./words";

export const MIN_PLAYERS = 4;
export const MAX_TABLE = 8;
export const CHIT_MS = 15_000;
export const PEEK_MS = 20_000;
export const VOTE_MS = 30_000;
export const REVEAL_MS = 5_000;
export const GUESS_MS = 20_000;
export const HOST_GRACE_MS = 30_000;
export const LEAVE_GRACE_MS = 120_000;
/** Someone away for less than this (screen lock, refresh) still counts as present when seating a game. */
export const PRESENT_GRACE_MS = 30_000;
export const MAX_NAME = 16;
export const MAX_CLUE = 40;
export const AVATAR_COUNT = 10;

export const POINTS = { insiderWin: 2, impostorWin: 4, correctBet: 1 } as const;

export const DEFAULT_SETTINGS: Settings = { clueSeconds: 30, discussSeconds: 60, clueMode: "typed" };

// ---------- helpers ----------

export function randInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic PRNG for tests and bots (mulberry32). */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomId(rng: Rng, len = 12): string {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[randInt(rng, chars.length)];
  return out;
}

export function createEvent(code: string, now: number): EventState {
  return {
    code,
    createdAt: now,
    hostId: null,
    settings: { ...DEFAULT_SETTINGS },
    players: {},
    order: [],
    tokens: {},
    mode: "lobby",
    games: {},
    usedWords: [],
    history: [],
    gameCounter: 0,
    tournament: null,
  };
}

/** Strip control characters, collapse spaces, trim, and cap the length. */
export function cleanText(raw: string, max: number): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function cleanName(raw: string): string {
  return cleanText(raw, MAX_NAME);
}

/** Make a name unique among other players: "Priya" -> "Priya 2". */
export function uniqueName(state: EventState, name: string, selfId?: string): string {
  const taken = new Set(
    Object.values(state.players)
      .filter((p) => p.id !== selfId)
      .map((p) => p.name.toLowerCase()),
  );
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, MAX_NAME - suffix.length) + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// ---------- clue rules ----------

/** Lowercase letter/number chunks: "Pine-apple!" -> ["pine", "apple"]. */
export function clueTokens(s: string): string[] {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** "mango" matches "mango", "mangos", "mangoes". */
function sameWord(token: string, w: string): boolean {
  return token === w || token === w + "s" || token === w + "es";
}

/**
 * Checks a typed clue against the secret word and the clues already given in this game.
 * Matches whole words, so "chair" is fine when the word is Chai, but catches "pine apple",
 * "p-i-n-e-a-p-p-l-e", plurals, and the main parts of two-word words ("cooker" for Pressure cooker).
 */
export function checkClue(text: string, word: string, earlier: string[]): string | null {
  const tokens = clueTokens(text);
  if (tokens.length === 0) return "Type a clue with letters or numbers.";
  const parts = clueTokens(word);
  const whole = parts.join("");
  for (let i = 0; i < tokens.length; i++) {
    let run = "";
    for (let j = i; j < tokens.length && run.length < whole.length + 2; j++) {
      run += tokens[j];
      if (sameWord(run, whole)) return "You can't say the word itself!";
    }
  }
  if (parts.length > 1 && tokens.some((t) => parts.some((p) => p.length >= 4 && sameWord(t, p)))) {
    return "You can't use part of the secret word!";
  }
  const key = (s: string) => clueTokens(s).map((t) => t.replace(/(es|s)$/, "")).join(" ");
  if (earlier.some((c) => key(c) === key(text))) return "Someone already said that! Try another clue.";
  return null;
}

export function gameOf(state: EventState, playerId: string): Game | null {
  for (const g of Object.values(state.games)) if (g.seats.includes(playerId)) return g;
  return null;
}

function emptyStats() {
  return {
    gamesPlayed: 0,
    impostorGames: 0,
    impostorWins: 0,
    insiderWins: 0,
    votesOnImpostor: 0,
    correctBets: 0,
    timesVotedOut: 0,
  };
}

// ---------- joining & presence ----------

export function addPlayer(
  state: EventState,
  rawName: string,
  avatar: number,
  now: number,
  rng: Rng,
): { player: Player; token: string } | { error: string } {
  const name = cleanName(rawName);
  if (!name) return { error: "Please enter a name." };
  if (!Number.isInteger(avatar) || avatar < 0 || avatar >= AVATAR_COUNT) return { error: "Pick an avatar." };
  if (state.order.length >= 200) return { error: "This event is full." };
  const id = randomId(rng);
  const token = randomId(rng, 24);
  const player: Player = {
    id,
    name: uniqueName(state, name),
    avatar,
    joinedAt: now,
    connected: true,
    disconnectedAt: null,
    left: false,
    score: 0,
    stats: emptyStats(),
  };
  state.players[id] = player;
  state.order.push(id);
  state.tokens[token] = id;
  if (!state.hostId) state.hostId = id;
  return { player, token };
}

export function setConnected(state: EventState, playerId: string, connected: boolean, now: number): void {
  const p = state.players[playerId];
  if (!p) return;
  p.connected = connected;
  p.disconnectedAt = connected ? null : now;
  if (connected) p.left = false;
  if (connected && !state.hostId) state.hostId = playerId;
}

function transferHost(state: EventState): void {
  const candidates = state.order
    .map((id) => state.players[id])
    .filter((p) => p.connected && !p.left && p.id !== state.hostId);
  state.hostId = candidates[0]?.id ?? state.hostId;
}

// ---------- game lifecycle ----------

function pickWord(state: EventState, rng: Rng) {
  let pool = WORD_LIST.filter((w) => !state.usedWords.includes(w.word));
  if (pool.length === 0) {
    state.usedWords = [];
    pool = WORD_LIST;
  }
  const entry = pool[randInt(rng, pool.length)];
  state.usedWords.push(entry.word);
  return entry;
}

export function createGame(
  state: EventState,
  tableId: string,
  seats: string[],
  now: number,
  rng: Rng,
  kind: GameKind = "casual",
): Game {
  const { word, category } = pickWord(state, rng);
  state.gameCounter += 1;
  const game: Game = {
    id: `g${state.gameCounter}`,
    kind,
    tableId,
    seats: seats.slice(),
    word,
    category,
    impostorChit: randInt(rng, seats.length),
    chits: seats.map(() => null),
    impostorId: null,
    phase: "chits",
    deadline: now + CHIT_MS,
    round: 0,
    alive: seats.slice(),
    turnOrder: [],
    turnIndex: 0,
    clues: [],
    ready: [],
    votes: {},
    reveal: null,
    tieStreak: 0,
    out: [],
    gone: [],
    bets: {},
    guessOptions: [],
    guess: null,
    winner: null,
    endReason: null,
    points: {},
  };
  state.games[tableId] = game;
  return game;
}

function dealRoles(game: Game, now: number): void {
  game.impostorId = game.chits[game.impostorChit];
  game.phase = "peek";
  game.ready = [];
  game.deadline = now + PEEK_MS;
}

/** Random starter among alive insiders; the impostor never starts. */
export function startRound(state: EventState, game: Game, now: number, rng: Rng): void {
  game.round += 1;
  game.votes = {};
  game.reveal = null;
  const insiders = game.alive.filter((id) => id !== game.impostorId);
  const starter = insiders[randInt(rng, insiders.length)];
  const at = game.alive.indexOf(starter);
  game.turnOrder = [...game.alive.slice(at), ...game.alive.slice(0, at)];
  game.turnIndex = 0;
  game.phase = "clues";
  game.deadline = now + state.settings.clueSeconds * 1000;
}

function advanceTurn(state: EventState, game: Game, now: number): void {
  game.turnIndex += 1;
  while (game.turnIndex < game.turnOrder.length && !game.alive.includes(game.turnOrder[game.turnIndex])) {
    game.turnIndex += 1;
  }
  if (game.turnIndex >= game.turnOrder.length) {
    game.phase = "discuss";
    game.ready = [];
    game.deadline = now + state.settings.discussSeconds * 1000;
  } else {
    game.deadline = now + state.settings.clueSeconds * 1000;
  }
}

function startVote(game: Game, now: number): void {
  game.phase = "vote";
  game.votes = {};
  game.ready = [];
  game.deadline = now + VOTE_MS;
}

/** Count valid votes. A unique top vote-getter is removed; anything else is a tie. */
export function tallyVotes(game: Game): { tally: Record<string, number>; top: string | null; cast: number } {
  const tally: Record<string, number> = {};
  let cast = 0;
  for (const [voter, target] of Object.entries(game.votes)) {
    if (!game.alive.includes(voter) || !game.alive.includes(target)) continue;
    tally[target] = (tally[target] ?? 0) + 1;
    cast += 1;
  }
  let best = 0;
  let top: string | null = null;
  let tied = false;
  for (const [id, n] of Object.entries(tally)) {
    if (n > best) {
      best = n;
      top = id;
      tied = false;
    } else if (n === best) tied = true;
  }
  return { tally, top: tied ? null : top, cast };
}

function resolveVote(state: EventState, game: Game, now: number): void {
  const { tally, top, cast } = tallyVotes(game);
  for (const [voter, target] of Object.entries(game.votes)) {
    if (target === game.impostorId && game.alive.includes(voter)) state.players[voter].stats.votesOnImpostor += 1;
  }
  if (top === null) {
    game.tieStreak += 1;
    game.reveal = { kind: "tie", removedId: null, tally, votesCast: cast };
  } else if (top === game.impostorId) {
    game.tieStreak = 0;
    game.reveal = { kind: "impostor", removedId: top, tally, votesCast: cast };
  } else {
    game.tieStreak = 0;
    game.alive = game.alive.filter((id) => id !== top);
    game.out.push(top);
    state.players[top].stats.timesVotedOut += 1;
    game.reveal = { kind: "insider", removedId: top, tally, votesCast: cast };
  }
  game.phase = "reveal";
  game.deadline = now + REVEAL_MS;
}

function afterReveal(state: EventState, game: Game, now: number, rng: Rng): void {
  const r = game.reveal!;
  if (r.kind === "tie") {
    if (game.tieStreak >= 2) return endGame(state, game, "impostor", "two-ties", now);
    return startRound(state, game, now, rng);
  }
  if (r.kind === "insider") {
    if (game.alive.length <= 2) return endGame(state, game, "impostor", "two-left", now);
    return startRound(state, game, now, rng);
  }
  const others = shuffle(
    WORDS[game.category].filter((w) => w !== game.word),
    rng,
  ).slice(0, 5);
  game.guessOptions = shuffle([game.word, ...others], rng);
  game.phase = "guess";
  game.deadline = now + GUESS_MS;
}

export function endGame(state: EventState, game: Game, winner: Winner | null, reason: EndReason, now: number): void {
  game.phase = "over";
  game.deadline = null;
  game.ready = [];
  game.winner = winner;
  game.endReason = reason;
  const points: Record<string, number> = {};
  const add = (id: string, n: number) => (points[id] = (points[id] ?? 0) + n);

  if (reason !== "cancelled" && game.impostorId) {
    for (const id of game.seats) {
      const p = state.players[id];
      p.stats.gamesPlayed += 1;
      if (id === game.impostorId) p.stats.impostorGames += 1;
    }
    if (winner === "impostor") {
      add(game.impostorId, POINTS.impostorWin);
      state.players[game.impostorId].stats.impostorWins += 1;
    } else if (winner === "insiders") {
      for (const id of game.seats) {
        if (id === game.impostorId) continue;
        add(id, POINTS.insiderWin);
        state.players[id].stats.insiderWins += 1;
      }
    }
    for (const [bettor, target] of Object.entries(game.bets)) {
      if (target === game.impostorId) {
        add(bettor, POINTS.correctBet);
        state.players[bettor].stats.correctBets += 1;
      }
    }
  }
  for (const [id, n] of Object.entries(points)) state.players[id].score += n;
  game.points = points;
  state.history.push({
    gameId: game.id,
    tableId: game.tableId,
    word: game.word,
    category: game.category,
    impostorId: game.impostorId,
    winner,
    endReason: reason,
    points,
  });
  onGameEnd(state, game, now);
}

/** Present = connected, or away only briefly; never someone who pressed Leave. */
export function isPresent(p: Player, now: number): boolean {
  if (p.left) return false;
  return p.connected || (p.disconnectedAt !== null && now - p.disconnectedAt < PRESENT_GRACE_MS);
}

/** Who may be seated in the next game. */
export function availablePlayers(state: EventState, now: number): string[] {
  return state.order.filter((id) => isPresent(state.players[id], now));
}

/** Removes a player from a running game (left or timed out). */
export function removeFromGame(state: EventState, game: Game, playerId: string, now: number, rng: Rng): void {
  if (game.phase === "over" || !game.seats.includes(playerId)) return;
  if (game.gone.includes(playerId)) return;

  if (game.phase === "chits") {
    // Roles not dealt yet: re-deal the chits for whoever is left.
    const seats = game.seats.filter((id) => id !== playerId);
    if (seats.length < MIN_PLAYERS) {
      game.seats = seats;
      return endGame(state, game, null, "cancelled", now);
    }
    game.seats = seats;
    game.alive = seats.slice();
    game.chits = seats.map(() => null);
    game.impostorChit = randInt(rng, seats.length);
    game.deadline = now + CHIT_MS;
    return;
  }

  game.gone.push(playerId);
  const wasAlive = game.alive.includes(playerId);
  game.alive = game.alive.filter((id) => id !== playerId);

  if (playerId === game.impostorId) return endGame(state, game, "insiders", "impostor-left", now);
  if (!wasAlive) return;
  if (game.alive.length <= 2) return endGame(state, game, "impostor", "two-left", now);

  if (game.phase === "peek") maybeAllReady(state, game, now, rng);
  else if (game.phase === "clues" && game.turnOrder[game.turnIndex] === playerId) advanceTurn(state, game, now);
  else if (game.phase === "vote") maybeAllVoted(state, game, now);
  else if (game.phase === "discuss") maybeAllReadyToVote(state, game, now);
}

function maybeAllReadyToVote(state: EventState, game: Game, now: number): void {
  const waiting = game.alive.filter((id) => state.players[id].connected && !game.ready.includes(id));
  if (waiting.length === 0) startVote(game, now);
}

function maybeAllReady(state: EventState, game: Game, now: number, rng: Rng): void {
  const waiting = game.alive.filter((id) => state.players[id].connected && !game.ready.includes(id));
  if (waiting.length === 0) startRound(state, game, now, rng);
}

function maybeAllVoted(state: EventState, game: Game, now: number): void {
  const waiting = game.alive.filter((id) => state.players[id].connected && !(id in game.votes));
  if (waiting.length === 0) resolveVote(state, game, now);
}

// ---------- actions ----------

export function applyAction(state: EventState, playerId: string, action: Action, now: number, rng: Rng): string | null {
  const me = state.players[playerId];
  if (!me) return "Unknown player.";
  const isHost = state.hostId === playerId;
  const game = gameOf(state, playerId);

  switch (action.type) {
    case "setSettings": {
      if (!isHost) return "Only the host can change settings.";
      if (Object.values(state.games).some((g) => g.phase !== "over")) return "Settings can be changed between games.";
      const s = action.settings;
      if (s.clueSeconds !== undefined) {
        if (!Number.isInteger(s.clueSeconds) || s.clueSeconds < 10 || s.clueSeconds > 120) return "Clue timer: 10–120s.";
        state.settings.clueSeconds = s.clueSeconds;
      }
      if (s.discussSeconds !== undefined) {
        if (!Number.isInteger(s.discussSeconds) || s.discussSeconds < 15 || s.discussSeconds > 300)
          return "Discussion timer: 15–300s.";
        state.settings.discussSeconds = s.discussSeconds;
      }
      if (s.clueMode !== undefined) {
        if (s.clueMode !== "typed" && s.clueMode !== "spoken") return "Bad clue mode.";
        state.settings.clueMode = s.clueMode;
      }
      return null;
    }

    case "start": {
      if (!isHost) return "Only the host can start.";
      const running = Object.values(state.games).some((g) => g.phase !== "over");
      if (running) return "A game is already running.";
      if (state.mode !== "lobby" && state.mode !== "table") return "Can't start now.";
      const players = availablePlayers(state, now);
      if (players.length < MIN_PLAYERS) return `Need at least ${MIN_PLAYERS} players.`;
      if (players.length > MAX_TABLE) {
        startTournament(state, players, now, rng);
        return null;
      }
      state.games = {};
      state.mode = "table";
      createGame(state, "T1", players, now, rng);
      return null;
    }

    case "pickChit": {
      if (!game || game.phase !== "chits") return "Not picking chits now.";
      if (game.chits.includes(playerId)) return "You already have a chit.";
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= game.chits.length || game.chits[i] !== null) return "That chit is taken.";
      game.chits[i] = playerId;
      if (game.chits.every((c) => c !== null)) dealRoles(game, now);
      return null;
    }

    case "ready": {
      if (!game) return "Not now.";
      if (game.phase === "peek") {
        if (!game.ready.includes(playerId)) game.ready.push(playerId);
        maybeAllReady(state, game, now, rng);
        return null;
      }
      if (game.phase === "discuss") {
        if (!game.alive.includes(playerId)) return "You're out of this game.";
        if (!game.ready.includes(playerId)) game.ready.push(playerId);
        maybeAllReadyToVote(state, game, now);
        return null;
      }
      if (game.phase === "over" && game.kind === "table" && game.deadline !== null) {
        if (!game.ready.includes(playerId)) game.ready.push(playerId);
        const waiting = game.seats.filter(
          (id) => state.players[id].connected && !state.players[id].left && !game.ready.includes(id),
        );
        if (waiting.length === 0) {
          game.deadline = null;
          advanceAfterOver(state, game, now, rng);
        }
        return null;
      }
      return "Not now.";
    }

    case "clue": {
      if (!game || game.phase !== "clues") return "Not clue time.";
      if (game.turnOrder[game.turnIndex] !== playerId) return "It's not your turn.";
      let text: string | null = null;
      if (state.settings.clueMode === "typed") {
        text = cleanText(String(action.text ?? "").slice(0, MAX_CLUE * 4), MAX_CLUE);
        if (!text) return "Type a clue.";
        const earlier = game.clues.map((c) => c.text).filter((c): c is string => !!c);
        const problem = checkClue(text, game.word, earlier);
        if (problem) return problem;
      }
      game.clues.push({ round: game.round, playerId, text, passed: false });
      advanceTurn(state, game, now);
      return null;
    }

    case "skipDiscussion": {
      if (!isHost) return "Only the host can skip.";
      const g = game?.phase === "discuss" ? game : Object.keys(state.games).length === 1 ? Object.values(state.games)[0] : null;
      if (!g || g.phase !== "discuss") return "Not in discussion.";
      startVote(g, now);
      return null;
    }

    case "vote": {
      if (!game || game.phase !== "vote") return "Not voting now.";
      if (!game.alive.includes(playerId)) return "You're out of this game.";
      if (playerId in game.votes) return "You already voted.";
      if (action.targetId === playerId || !game.alive.includes(action.targetId)) return "Pick another player.";
      game.votes[playerId] = action.targetId;
      maybeAllVoted(state, game, now);
      return null;
    }

    case "guess": {
      if (!game || game.phase !== "guess") return "Not guessing now.";
      if (playerId !== game.impostorId) return "Only the impostor guesses.";
      if (!game.guessOptions.includes(action.word)) return "Pick one of the options.";
      game.guess = action.word;
      const right = action.word === game.word;
      endGame(state, game, right ? "impostor" : "insiders", right ? "guessed" : "caught", now);
      return null;
    }

    case "bet": {
      if (!game || !canBet(game, playerId)) return "You can't bet now.";
      const t = action.targetId;
      if (t === playerId || !game.alive.includes(t)) return "Pick a player still in.";
      game.bets[playerId] = t;
      return null;
    }

    case "predict": {
      const t = state.tournament;
      if (!t || !canPredict(state, playerId)) return "You can't predict now.";
      const final = state.games.F;
      if (!final.seats.includes(action.targetId)) return "Pick a finalist.";
      t.predictions[playerId] = action.targetId;
      return null;
    }

    case "startFinal": {
      if (!isHost) return "Only the host can do that.";
      if (state.tournament?.stage !== "qualify") return "Not yet.";
      startFinal(state, now, rng);
      return null;
    }

    case "toLobby": {
      if (!isHost) return "Only the host can do that.";
      if (Object.values(state.games).some((g) => g.phase !== "over")) return "Finish the game first.";
      state.mode = "lobby";
      state.games = {};
      state.tournament = null;
      return null;
    }

    case "finish": {
      if (!isHost) return "Only the host can do that.";
      if (Object.values(state.games).some((g) => g.phase !== "over")) return "Finish the game first.";
      state.mode = "podium";
      return null;
    }

    case "leave": {
      me.left = true;
      if (game) removeFromGame(state, game, playerId, now, rng);
      if (isHost) transferHost(state);
      return null;
    }
  }
  return "Unknown action.";
}

/** Removed players bet once, until the impostor is unmasked. */
export function canBet(game: Game, playerId: string): boolean {
  if (!game.out.includes(playerId) || playerId in game.bets) return false;
  if (game.phase === "over" || game.phase === "guess") return false;
  if (game.phase === "reveal" && game.reveal?.kind === "impostor") return false;
  return true;
}

// ---------- time ----------

/** Earliest moment something must happen without player input. */
export function nextDeadline(state: EventState): number | null {
  let t = Infinity;
  for (const g of Object.values(state.games)) {
    if (g.deadline !== null) t = Math.min(t, g.deadline);
    if (g.phase === "over") continue;
    for (const id of g.alive) {
      const p = state.players[id];
      if (!p.connected && p.disconnectedAt !== null) t = Math.min(t, p.disconnectedAt + LEAVE_GRACE_MS);
    }
  }
  if (state.tournament?.deadline != null) t = Math.min(t, state.tournament.deadline);
  const host = state.hostId ? state.players[state.hostId] : null;
  if (host && !host.connected && host.disconnectedAt !== null) {
    const others = state.order.some((id) => id !== host.id && state.players[id].connected && !state.players[id].left);
    if (others) t = Math.min(t, host.disconnectedAt + HOST_GRACE_MS);
  }
  return t === Infinity ? null : t;
}

/** Advance every timer that has expired by `now`. */
export function tick(state: EventState, now: number, rng: Rng): void {
  for (let guard = 0; guard < 2000; guard++) {
    if (!tickOnce(state, now, rng)) return;
  }
}

function tickOnce(state: EventState, now: number, rng: Rng): boolean {
  // Host handover
  const host = state.hostId ? state.players[state.hostId] : null;
  if (host && !host.connected && host.disconnectedAt !== null && host.disconnectedAt + HOST_GRACE_MS <= now) {
    const before = state.hostId;
    transferHost(state);
    if (state.hostId !== before) return true;
  }

  if (tickTournament(state, now, rng)) return true;

  for (const game of Object.values(state.games)) {
    if (game.phase === "over") {
      // Tournament tables move on to their next game after a short pause.
      if (game.deadline !== null && game.deadline <= now) {
        const at = game.deadline;
        game.deadline = null;
        advanceAfterOver(state, game, at, rng);
        return true;
      }
      continue;
    }
    // Long disconnects count as leaving this game.
    for (const id of game.alive.slice()) {
      const p = state.players[id];
      if (!p.connected && p.disconnectedAt !== null && p.disconnectedAt + LEAVE_GRACE_MS <= now) {
        removeFromGame(state, game, id, now, rng);
        return true;
      }
    }
    if (game.deadline === null || game.deadline > now) continue;
    const at = game.deadline; // chain timers from the scheduled moment, not from a late wake-up
    switch (game.phase) {
      case "chits": {
        const unpicked = shuffle(
          game.seats.filter((id) => !game.chits.includes(id)),
          rng,
        );
        game.chits = game.chits.map((c) => c ?? unpicked.pop()!);
        dealRoles(game, at);
        break;
      }
      case "peek":
        startRound(state, game, at, rng);
        break;
      case "clues":
        game.clues.push({ round: game.round, playerId: game.turnOrder[game.turnIndex], text: null, passed: true });
        advanceTurn(state, game, at);
        break;
      case "discuss":
        startVote(game, at);
        break;
      case "vote":
        resolveVote(state, game, at);
        break;
      case "reveal":
        afterReveal(state, game, at, rng);
        break;
      case "guess":
        endGame(state, game, "insiders", "caught", at);
        break;
    }
    return true;
  }
  return false;
}
