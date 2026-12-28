import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, ClientMessage, ServerMessage, View } from "../shared/protocol";

export type ConnStatus = "connecting" | "open" | "reconnecting";

const tokenKey = (code: string) => `chaispy:token:${code}`;

export function getProfile(): { name: string; avatar: number } | null {
  try {
    return JSON.parse(localStorage.getItem("chaispy:profile") ?? "null");
  } catch {
    return null;
  }
}

export function saveProfile(name: string, avatar: number): void {
  localStorage.setItem("chaispy:profile", JSON.stringify({ name, avatar }));
}

export interface Room {
  status: ConnStatus;
  view: View | null;
  needJoin: boolean;
  error: string | null;
  clearError(): void;
  /** Server clock minus local clock, in ms. */
  offset: number;
  join(name: string, avatar: number): void;
  act(action: Action): void;
  forget(): void;
}

/**
 * One WebSocket per event, with automatic reconnect. Reconnects on network drops,
 * on returning from a locked screen, and when the tab comes back online.
 */
export function useRoom(code: string): Room {
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [view, setView] = useState<View | null>(null);
  const [needJoin, setNeedJoin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const retry = useRef(0);
  const alive = useRef(true);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pinger: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      if (!alive.current) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/ws/${code}`);
      wsRef.current = ws;
      ws.onopen = () => {
        retry.current = 0;
        setStatus("open");
        ws.send(JSON.stringify({ type: "hello", token: localStorage.getItem(tokenKey(code)) ?? undefined }));
        clearInterval(pinger);
        pinger = setInterval(() => send({ type: "ping" }), 20_000);
      };
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        switch (msg.type) {
          case "welcome":
            localStorage.setItem(tokenKey(code), msg.token);
            setNeedJoin(false);
            break;
          case "needJoin":
            localStorage.removeItem(tokenKey(code));
            setNeedJoin(true);
            break;
          case "view":
            setOffset(msg.view.now - Date.now());
            setView(msg.view);
            break;
          case "pong":
            setOffset(msg.now - Date.now());
            break;
          case "error":
            setError(msg.message);
            break;
        }
      };
      ws.onclose = () => {
        clearInterval(pinger);
        if (wsRef.current !== ws || !alive.current) return;
        wsRef.current = null;
        setStatus("reconnecting");
        const wait = Math.min(5000, 300 * 2 ** retry.current++);
        timer = setTimeout(connect, wait);
      };
    };

    const wake = () => {
      if (document.visibilityState !== "visible") return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        clearTimeout(timer);
        retry.current = 0;
        connect();
      } else send({ type: "ping" });
    };

    connect();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      alive.current = false;
      clearTimeout(timer);
      clearInterval(pinger);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      wsRef.current?.close();
    };
  }, [code, send]);

  return {
    status,
    view,
    needJoin,
    error,
    clearError: () => setError(null),
    offset,
    join: (name, avatar) => send({ type: "join", name, avatar }),
    act: (action) => send({ type: "action", action }),
    forget: () => localStorage.removeItem(tokenKey(code)),
  };
}

/** Seconds left until a server deadline, ticking. */
export function useCountdown(deadline: number | null, offset: number): number | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (deadline === null) return;
    const iv = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(iv);
  }, [deadline]);
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + offset)) / 1000));
}
