// Server-owned state for one event (one Durable Object). Never sent to clients as-is:
// clients receive a per-player projection built by `viewFor` in view.ts.

export type ClueMode = "typed" | "spoken";

export interface Settings {
  clueSeconds: number;
  discussSeconds: number;
  clueMode: ClueMode;
}

export interface PlayerStats {
  gamesPlayed: number;
  impostorGames: number;
  impostorWins: number;
  insiderWins: number;
  votesOnImpostor: number;
  correctBets: number;
  timesVotedOut: number;
}

export interface Player {
  id: string;
  name: string;
  avatar: number; // 0..9
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  left: boolean; // pressed "Leave"; stays in scores, never seated again until rejoin
  score: number;
  stats: PlayerStats;
}

export type GamePhase = "chits" | "peek" | "clues" | "discuss" | "vote" | "reveal" | "guess" | "over";

export interface Clue {
  round: number;
  playerId: string;
  text: string | null; // null = spoken aloud (spoken mode) or passed
  passed: boolean;
}

export type RevealKind = "tie" | "insider" | "impostor";

export interface Reveal {
  kind: RevealKind;
  removedId: string | null;
  tally: Record<string, number>;
  votesCast: number;
}

export type Winner = "impostor" | "insiders";
export type EndReason =
  | "guessed" // caught impostor guessed the word
  | "caught" // caught impostor guessed wrong / ran out of time
  | "two-left"
  | "two-ties"
  | "impostor-left"
  | "cancelled";

export interface Game {
  id: string;
  tableId: string;
  seats: string[]; // seat order
  word: string;
  category: string;
  impostorChit: number; // chit index that carries the impostor role
  chits: (string | null)[]; // chit index -> player who took it
  impostorId: string | null; // set once every chit is taken
  phase: GamePhase;
  deadline: number | null;
  round: number;
  alive: string[];
  turnOrder: string[];
  turnIndex: number;
  clues: Clue[];
  ready: string[];
  votes: Record<string, string>; // voter -> target (secret)
  reveal: Reveal | null;
  tieStreak: number;
  out: string[]; // voted out (insiders), in order
  gone: string[]; // left / timed out mid-game
  bets: Record<string, string>; // removed player -> suspected impostor
  guessOptions: string[];
  guess: string | null;
  winner: Winner | null;
  endReason: EndReason | null;
  points: Record<string, number>;
}

export type EventMode = "lobby" | "table" | "tournament" | "podium";

export interface GameSummary {
  gameId: string;
  tableId: string;
  word: string;
  category: string;
  impostorId: string | null;
  winner: Winner | null;
  endReason: EndReason | null;
  points: Record<string, number>;
}

export interface EventState {
  code: string;
  createdAt: number;
  hostId: string | null;
  settings: Settings;
  players: Record<string, Player>;
  order: string[]; // join order
  tokens: Record<string, string>; // secret token -> playerId (never sent)
  mode: EventMode;
  games: Record<string, Game>; // tableId -> current game
  usedWords: string[];
  history: GameSummary[];
  gameCounter: number;
}

export type Rng = () => number; // [0, 1)
