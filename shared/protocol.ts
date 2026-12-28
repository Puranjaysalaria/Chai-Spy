import type {
  ClueMode,
  EndReason,
  EventMode,
  GamePhase,
  PlayerStats,
  RevealKind,
  Settings,
  Winner,
} from "./types";

// ---------- client -> server ----------

export type Action =
  | { type: "setSettings"; settings: Partial<Settings> }
  | { type: "start" }
  | { type: "pickChit"; index: number }
  | { type: "ready" }
  | { type: "clue"; text?: string }
  | { type: "skipDiscussion" }
  | { type: "vote"; targetId: string }
  | { type: "guess"; word: string }
  | { type: "bet"; targetId: string }
  | { type: "predict"; targetId: string }
  | { type: "startFinal" }
  | { type: "toLobby" }
  | { type: "finish" }
  | { type: "leave" };

export type ClientMessage =
  /** First message on every socket. Token resumes an existing player. */
  | { type: "hello"; token?: string }
  | { type: "join"; name: string; avatar: number }
  | { type: "action"; action: Action }
  | { type: "ping" };

// ---------- server -> client ----------

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: number;
  connected: boolean;
  left: boolean;
  score: number;
  stats: PlayerStats;
}

export interface ClueView {
  round: number;
  playerId: string;
  text: string | null;
  passed: boolean;
}

export interface GameView {
  id: string;
  kind: "casual" | "table" | "final";
  tableId: string;
  phase: GamePhase;
  deadline: number | null;
  seats: string[];
  category: string;
  /** Present only for insiders, and for everyone once the game is over. */
  word: string | null;
  /** Your own role, null if you are watching or roles are not dealt yet. */
  myRole: "insider" | "impostor" | null;
  /** Revealed only once the impostor is caught or the game is over. */
  impostorId: string | null;
  chitsTaken: boolean[];
  myChit: number | null;
  round: number;
  alive: string[];
  turnOrder: string[];
  turnIndex: number;
  clues: ClueView[];
  ready: string[];
  voted: string[]; // who has voted, never for whom
  myVote: string | null;
  reveal: { kind: RevealKind; removedId: string | null; tally: Record<string, number>; votesCast: number } | null;
  tieStreak: number;
  out: string[];
  gone: string[];
  canBet: boolean;
  myBet: string | null;
  /** Only sent to the impostor during the guess phase. */
  guessOptions: string[];
  guess: string | null;
  winner: Winner | null;
  endReason: EndReason | null;
  points: Record<string, number>;
  bets: Record<string, string> | null; // revealed at game over
}

export interface TournamentView {
  stage: "tables" | "qualify" | "final" | "done";
  gamesPerTable: number;
  deadline: number | null;
  tables: { id: string; players: string[]; gamesPlayed: number; done: boolean; phase: GamePhase | null }[];
  tablePoints: Record<string, number>;
  myTableId: string | null;
  finalists: string[];
  byDraw: string[];
  qualifiersPerTable: number;
  canPredict: boolean;
  myPrediction: string | null;
  predictionsIn: number;
  /** Revealed once the final is over. */
  predictions: Record<string, string> | null;
  crowd: Record<string, number>;
  standings: string[];
}

export interface View {
  now: number;
  code: string;
  meId: string | null;
  hostId: string | null;
  settings: Settings;
  mode: EventMode;
  players: PublicPlayer[];
  /** The game at your table (or the one you are watching). */
  game: GameView | null;
  /** True if you are in the event but not seated in the current game. */
  watching: boolean;
  gamesPlayed: number;
  tournament: TournamentView | null;
}

export type ServerMessage =
  | { type: "welcome"; playerId: string; token: string }
  | { type: "needJoin" }
  | { type: "view"; view: View }
  | { type: "error"; message: string }
  | { type: "pong"; now: number };

export const CLUE_MODES: ClueMode[] = ["typed", "spoken"];
