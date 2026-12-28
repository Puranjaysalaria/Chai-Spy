import { DurableObject } from "cloudflare:workers";
import { addPlayer, applyAction, createEvent, nextDeadline, setConnected, tick } from "../shared/engine";
import type { ClientMessage, ServerMessage } from "../shared/protocol";
import type { EventState, Rng } from "../shared/types";
import { viewFor } from "../shared/view";

interface Attachment {
  playerId: string | null;
}

/** Events with no sockets and no running timers are deleted after this long. */
const IDLE_CLEANUP_MS = 24 * 60 * 60 * 1000;

const rng: Rng = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 4294967296;
};

/** Fill in fields added after an event was saved, so older events keep working. */
function upgrade(state: EventState): void {
  state.tournament ??= null;
  for (const g of Object.values(state.games)) g.kind ??= "casual";
}

/** One Durable Object per event. It owns roles, timers, votes and scores. */
export class EventRoom extends DurableObject<Env> {
  private state: EventState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<EventState>("state")) ?? null;
      if (this.state) upgrade(this.state);
    });
  }

  /** RPC: create the event. Returns false if the code is already taken. */
  async init(code: string): Promise<boolean> {
    if (this.state) return false;
    this.state = createEvent(code, Date.now());
    await this.save();
    return true;
  }

  async exists(): Promise<boolean> {
    return this.state !== null;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    if (!this.state) return new Response("No such game", { status: 404 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const state = this.state;
    if (!state || typeof raw !== "string" || raw.length > 2000) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const now = Date.now();
    const att = (ws.deserializeAttachment() as Attachment | null) ?? { playerId: null };

    switch (msg.type) {
      case "ping":
        this.send(ws, { type: "pong", now });
        return;

      case "hello": {
        const playerId = msg.token ? state.tokens[msg.token] : undefined;
        if (!playerId) {
          this.send(ws, { type: "needJoin" });
          this.send(ws, { type: "view", view: viewFor(state, null, now) });
          return;
        }
        ws.serializeAttachment({ playerId } satisfies Attachment);
        setConnected(state, playerId, true, now);
        this.send(ws, { type: "welcome", playerId, token: msg.token! });
        break;
      }

      case "join": {
        if (att.playerId) return;
        const r = addPlayer(state, String(msg.name ?? ""), Number(msg.avatar), now, rng);
        if ("error" in r) {
          this.send(ws, { type: "error", message: r.error });
          return;
        }
        ws.serializeAttachment({ playerId: r.player.id } satisfies Attachment);
        this.send(ws, { type: "welcome", playerId: r.player.id, token: r.token });
        break;
      }

      case "action": {
        if (!att.playerId || !msg.action || typeof msg.action !== "object") return;
        const err = applyAction(state, att.playerId, msg.action, now, rng);
        if (err) {
          this.send(ws, { type: "error", message: err });
          return;
        }
        break;
      }

      default:
        return;
    }
    await this.commit(now);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.dropSocket(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropSocket(ws);
  }

  private async dropSocket(ws: WebSocket): Promise<void> {
    const state = this.state;
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!state || !att?.playerId) return;
    const stillOpen = this.ctx
      .getWebSockets()
      .some((other) => other !== ws && (other.deserializeAttachment() as Attachment | null)?.playerId === att.playerId);
    if (stillOpen) return;
    const now = Date.now();
    setConnected(state, att.playerId, false, now);
    await this.commit(now);
  }

  async alarm(): Promise<void> {
    if (!this.state) return;
    const now = Date.now();
    if (nextDeadline(this.state) === null && this.ctx.getWebSockets().length === 0) {
      // Idle cleanup alarm: nobody here and nothing scheduled.
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }
    await this.commit(now);
  }

  /** Advance timers, persist, reschedule, broadcast. */
  private async commit(now: number): Promise<void> {
    const state = this.state!;
    tick(state, now, rng);
    await this.save();
    const next = nextDeadline(state);
    if (next === null) await this.ctx.storage.setAlarm(now + IDLE_CLEANUP_MS);
    else await this.ctx.storage.setAlarm(Math.max(next, now + 10));
    this.broadcast(now);
  }

  private async save(): Promise<void> {
    await this.ctx.storage.put("state", this.state);
  }

  private broadcast(now: number): void {
    const state = this.state!;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      this.send(ws, { type: "view", view: viewFor(state, att?.playerId ?? null, now) });
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket already closing; the close handler will clean up
    }
  }
}
