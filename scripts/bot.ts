// A scripted player that speaks the real WebSocket protocol. Used by scripts/bots.ts.

import type { Action, ClientMessage, ServerMessage, View } from "../shared/protocol";

export interface BotOptions {
  base: string; // http(s)://host:port
  code: string;
  name: string;
  avatar: number;
  isHost?: boolean;
  delay?: [number, number]; // think time range in ms
  chaos?: number; // probability per view of dropping the socket and reconnecting
  log?: (msg: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

export class Bot {
  view: View | null = null;
  playerId: string | null = null;
  token: string | null = null;
  errors: string[] = [];
  reconnects = 0;
  closed = false;
  private ws: WebSocket | null = null;
  get online(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
  private pending = new Set<string>(); // de-dupe actions per phase
  onView?: (bot: Bot) => void;

  constructor(readonly opts: BotOptions) {}

  connect(): Promise<void> {
    const url = this.opts.base.replace(/^http/, "ws") + `/ws/${this.opts.code}`;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.send({ type: "hello", token: this.token ?? undefined });
        resolve();
      };
      ws.onerror = () => reject(new Error(`${this.opts.name}: socket error`));
      ws.onclose = () => {
        if (this.ws !== ws) return; // replaced, or dropped on purpose by bounce()
        this.ws = null;
        if (!this.closed) void this.reconnect(); // network drop: come back, like the real client
      };
      ws.onmessage = (ev) => this.handle(JSON.parse(String(ev.data)) as ServerMessage);
    });
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }

  /** Simulate a screen lock / refresh: drop the socket and come back with the same token. */
  async bounce(): Promise<void> {
    const old = this.ws;
    this.ws = null;
    old?.close();
    this.reconnects += 1;
    await this.reconnect();
  }

  private reconnecting = false;

  /** Like the real client: keep retrying with growing delays (capped at 5s) until it works. */
  private async reconnect(): Promise<void> {
    if (this.reconnecting) return;
    this.reconnecting = true;
    try {
      for (let attempt = 0; attempt < 20 && !this.closed && !this.online; attempt++) {
        await sleep(Math.min(5000, (200 + Math.random() * 800) * 2 ** attempt));
        try {
          await this.connect();
          return;
        } catch {
          this.errors.push("reconnect failed, retrying");
        }
      }
    } finally {
      this.reconnecting = false;
    }
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private act(key: string, action: Action): void {
    if (this.pending.has(key)) return;
    this.pending.add(key);
    const [lo, hi] = this.opts.delay ?? [50, 300];
    setTimeout(() => this.send({ type: "action", action }), lo + Math.random() * (hi - lo));
  }

  private handle(msg: ServerMessage): void {
    switch (msg.type) {
      case "needJoin":
        this.send({ type: "join", name: this.opts.name, avatar: this.opts.avatar });
        return;
      case "welcome":
        this.playerId = msg.playerId;
        this.token = msg.token;
        return;
      case "error":
        this.errors.push(msg.message);
        if (msg.message === "That chit is taken." && this.view?.game) this.pending.delete(`${this.view.game.id}:chit`);
        this.opts.log?.(`${this.opts.name} error: ${msg.message}`);
        return;
      case "view":
        this.view = msg.view;
        this.play(msg.view);
        this.onView?.(this);
        if (this.opts.chaos && this.token && Math.random() < this.opts.chaos && !this.closed) void this.bounce();
        return;
    }
  }

  get isHost(): boolean {
    return !!this.view && this.view.hostId === this.playerId;
  }

  private play(v: View): void {
    const me = this.playerId;
    const g = v.game;
    if (!me || !g) return;
    if (v.tournament?.canPredict && g.kind === "final") {
      this.act(`${g.id}:predict`, { type: "predict", targetId: pick(g.seats) });
    }
    if (v.watching) return;
    const k = `${g.id}:${g.phase}:${g.round}:${g.turnIndex}`;
    switch (g.phase) {
      case "chits":
        if (g.myChit === null) {
          const free = g.chitsTaken.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
          if (free.length) this.act(`${g.id}:chit`, { type: "pickChit", index: pick(free) });
        }
        break;
      case "peek":
        if (!g.ready.includes(me)) this.act(k, { type: "ready" });
        break;
      case "clues":
        if (g.turnOrder[g.turnIndex] === me) {
          this.act(k, v.settings.clueMode === "typed" ? { type: "clue", text: `hint ${g.round}${g.turnIndex}` } : { type: "clue" });
        }
        break;
      case "discuss":
        if (g.alive.includes(me) && !g.ready.includes(me)) this.act(k, { type: "ready" });
        break;
      case "over":
        if (g.kind === "table" && g.deadline !== null && !g.ready.includes(me)) this.act(k, { type: "ready" });
        break;
      case "vote":
        if (g.alive.includes(me) && !g.voted.includes(me)) {
          const others = g.alive.filter((id) => id !== me);
          this.act(k, { type: "vote", targetId: pick(others) });
        }
        break;
      case "guess":
        if (g.myRole === "impostor" && g.guessOptions.length) this.act(k, { type: "guess", word: pick(g.guessOptions) });
        break;
    }
    if (g.canBet) {
      const suspects = g.seats.filter((id) => id !== me && !g.out.includes(id));
      this.act(`${g.id}:bet`, { type: "bet", targetId: pick(suspects) });
    }
  }

  /** Host-only commands, sent directly. */
  command(action: Action): void {
    this.send({ type: "action", action });
  }
}

export async function createEvent(base: string): Promise<string> {
  const res = await fetch(`${base}/api/events`, { method: "POST" });
  if (!res.ok) throw new Error(`create failed: ${res.status}`);
  return ((await res.json()) as { code: string }).code;
}
