import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { MAX_TABLE, MIN_PLAYERS } from "../shared/engine";
import { GAMES_PER_TABLE } from "../shared/tournament";
import type { PublicPlayer, View } from "../shared/protocol";
import type { Settings } from "../shared/types";
import { computeTitles, rankByScore } from "../shared/titles";
import { navigate } from "./App";
import { AVATARS, Avatar } from "./avatars";
import { GameScreen } from "./GameScreens";
import { QualifyScreen } from "./TournamentScreens";
import { type Room, getProfile, saveProfile, useRoom } from "./net";
import { setMuted, useMuted } from "./sound";
import { useGameSounds } from "./useGameSounds";

export interface Ctx {
  view: View;
  room: Room;
  meId: string;
  isHost: boolean;
  byId: Record<string, PublicPlayer>;
}

export function RoomScreen({ code }: { code: string }) {
  const room = useRoom(code);
  const { view, needJoin, status } = room;
  useGameSounds(view);

  useEffect(() => {
    if (!room.error) return;
    const t = setTimeout(room.clearError, 3000);
    return () => clearTimeout(t);
  }, [room.error, room.clearError]);

  const byId = useMemo(() => Object.fromEntries((view?.players ?? []).map((p) => [p.id, p])), [view?.players]);

  let body: React.ReactNode;
  if (needJoin) body = <ProfileScreen room={room} code={code} />;
  else if (!view || !view.meId) body = <main className="screen center">Connecting…</main>;
  else {
    const ctx: Ctx = { view, room, meId: view.meId, isHost: view.hostId === view.meId, byId };
    if (view.mode === "podium") body = <Podium ctx={ctx} />;
    else if (view.mode === "tournament" && view.tournament?.stage === "qualify") body = <QualifyScreen ctx={ctx} />;
    else if (view.game) body = <GameScreen ctx={ctx} />;
    else body = <Lobby ctx={ctx} />;
  }

  return (
    <div className="app">
      <TopBar code={code} room={room} />
      {status !== "open" && <div className="banner">{status === "connecting" ? "Connecting…" : "Reconnecting…"}</div>}
      {body}
      {room.error && (
        <div className="toast" role="alert" onClick={room.clearError}>
          {room.error}
        </div>
      )}
    </div>
  );
}

function TopBar({ code, room }: { code: string; room: Room }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);
  const joined = !!room.view?.meId;
  return (
    <header className="topbar">
      <span className="topbar-code">{code}</span>
      <span className="spacer" />
      <MuteButton />
      {joined && (
        <button
          className="btn small ghost"
          onClick={() => {
            if (!confirm) return setConfirm(true);
            room.act({ type: "leave" });
            navigate("/");
          }}
        >
          {confirm ? "Tap again to leave" : "Leave"}
        </button>
      )}
    </header>
  );
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      className="icon-btn"
      onClick={() => setMuted(!muted)}
      aria-label={muted ? "Turn sound on" : "Mute sound"}
      aria-pressed={muted}
      title={muted ? "Sound off" : "Sound on"}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        {muted ? (
          <path d="M16 9.5l5 5M21 9.5l-5 5" />
        ) : (
          <>
            <path d="M15.5 9a4 4 0 0 1 0 6" />
            <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
          </>
        )}
      </svg>
    </button>
  );
}

// ---------- name + avatar ----------

function ProfileScreen({ room, code }: { room: Room; code: string }) {
  const saved = getProfile();
  const [name, setName] = useState(saved?.name ?? "");
  const [avatar, setAvatar] = useState<number | null>(saved?.avatar ?? null);
  const taken = new Set((room.view?.players ?? []).filter((p) => !p.left).map((p) => p.avatar));
  const inGame = !!room.view?.game && room.view.game.phase !== "over";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || avatar === null) return;
    saveProfile(name.trim(), avatar);
    room.join(name.trim(), avatar);
  };

  return (
    <main className="screen">
      <form className="stack" onSubmit={submit}>
        <h2>Joining {code}</h2>
        {inGame && <p className="hint">A game is on. You'll watch this one and play the next.</p>}
        <label className="label" htmlFor="name">
          Your name or nickname
        </label>
        <input
          id="name"
          className="input"
          maxLength={16}
          autoComplete="nickname"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Priya"
        />
        <span className="label">Pick your chai buddy</span>
        <div className="avatar-grid">
          {AVATARS.map((a, i) => (
            <button
              type="button"
              key={a.name}
              className={`avatar-pick ${avatar === i ? "selected" : ""} ${taken.has(i) ? "taken" : ""}`}
              onClick={() => setAvatar(i)}
              aria-label={a.name}
              aria-pressed={avatar === i}
            >
              <Avatar index={i} size={52} mood={avatar === i ? "excited" : "happy"} />
              <small>{a.name}</small>
            </button>
          ))}
        </div>
        <button className="btn primary big" type="submit" disabled={!name.trim() || avatar === null}>
          Let's go
        </button>
      </form>
    </main>
  );
}

// ---------- lobby ----------

function Lobby({ ctx }: { ctx: Ctx }) {
  const { view, isHost, room } = ctx;
  const present = view.players.filter((p) => p.connected && !p.left);
  const url = `${location.origin}/e/${view.code}`;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#2B2118", light: "#00000000" } }).then(setQr);
  }, [url]);

  const n = present.length;
  const canStart = n >= MIN_PLAYERS;
  const tables = Math.ceil(n / MAX_TABLE);

  return (
    <main className="screen">
      <section className="card center">
        <p className="label">Scan to join, or enter code</p>
        <div className="big-code">{view.code}</div>
        {qr && <img className="qr" src={qr} alt={`QR code to join ${view.code}`} />}
      </section>

      <section className="card">
        <h3>
          At the table <span className="count">{n}</span>
        </h3>
        <ul className="player-list">
          {view.players
            .filter((p) => !p.left)
            .map((p) => (
              <PlayerRow key={p.id} p={p} host={p.id === view.hostId} me={p.id === ctx.meId} />
            ))}
        </ul>
      </section>

      {isHost ? <HostSettings settings={view.settings} room={room} /> : <SettingsSummary settings={view.settings} />}

      <div className="action-bar">
        {isHost ? (
          <>
            <button className="btn primary big" disabled={!canStart} onClick={() => room.act({ type: "start" })}>
              {n > MAX_TABLE ? `Start tournament · ${tables} tables` : "Start game"}
            </button>
            <p className="hint center">
              {n < MIN_PLAYERS
                ? `Need ${MIN_PLAYERS - n} more to start`
                : n > MAX_TABLE
                  ? `Each table plays ${GAMES_PER_TABLE} games, then the best meet in a final.`
                  : `${MAX_TABLE + 1}+ players makes it a tournament.`}
            </p>
          </>
        ) : (
          <p className="hint">Waiting for the host to start…</p>
        )}
      </div>
    </main>
  );
}

export function PlayerRow({ p, host, me, extra }: { p: PublicPlayer; host?: boolean; me?: boolean; extra?: React.ReactNode }) {
  return (
    <li className={`player-row ${p.connected ? "" : "offline"}`}>
      <Avatar index={p.avatar} size={40} mood={p.connected ? "happy" : "sleepy"} />
      <span className="player-name">
        {p.name}
        {me && <em> (you)</em>}
        {host && <span className="tag">host</span>}
        {!p.connected && <span className="tag muted">away</span>}
      </span>
      {extra}
    </li>
  );
}

function HostSettings({ settings, room }: { settings: Settings; room: Room }) {
  const set = (s: Partial<Settings>) => room.act({ type: "setSettings", settings: s });
  return (
    <section className="card">
      <h3>Settings</h3>
      <Segmented
        label="Clue timer"
        value={settings.clueSeconds}
        options={[20, 30, 45, 60]}
        format={(v) => `${v}s`}
        onChange={(v) => set({ clueSeconds: v })}
      />
      <Segmented
        label="Discussion"
        value={settings.discussSeconds}
        options={[30, 60, 90, 120]}
        format={(v) => `${v}s`}
        onChange={(v) => set({ discussSeconds: v })}
      />
      <Segmented
        label="Clues are"
        value={settings.clueMode}
        options={["typed", "spoken"] as const}
        format={(v) => (v === "typed" ? "Typed" : "Spoken")}
        onChange={(v) => set({ clueMode: v })}
      />
    </section>
  );
}

function SettingsSummary({ settings }: { settings: Settings }) {
  return (
    <p className="hint center">
      {settings.clueMode === "typed" ? "Typed" : "Spoken"} clues · {settings.clueSeconds}s per clue · {settings.discussSeconds}s
      discussion
    </p>
  );
}

function Segmented<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly T[];
  format: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented-row">
      <span className="label">{props.label}</span>
      <div className="segmented" role="radiogroup" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={String(o)}
            role="radio"
            aria-checked={o === props.value}
            className={o === props.value ? "on" : ""}
            onClick={() => props.onChange(o)}
          >
            {props.format(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- podium ----------

function Podium({ ctx }: { ctx: Ctx }) {
  const { view, isHost, room, byId } = ctx;
  const t = view.tournament;
  const played = view.players.filter((p) => p.stats.gamesPlayed > 0);
  // In a tournament the standings come from the server: finalists first.
  const ranked =
    t && t.standings.length
      ? t.standings
          .map((id) => played.find((p) => p.id === id))
          .filter((p): p is PublicPlayer => !!p)
          .map((p, i) => ({ ...p, rank: i + 1 }))
      : rankByScore(played);
  const titles = computeTitles(ranked);
  // Crystal Ball: a correct crowd predictor, preferring someone without an award yet.
  const callers = t ? Object.entries(t.crowd).filter(([, n]) => n > 0).map(([id]) => id) : [];
  const awarded = new Set(titles.map((x) => x.playerId));
  const caller = callers.find((id) => !awarded.has(id)) ?? callers[0];
  if (caller) {
    titles.push({ key: "crowd", title: "Crystal Ball", blurb: "Called the final's impostor from the crowd", playerId: caller });
  }
  const top = ranked.slice(0, 3);
  return (
    <main className="screen">
      <h2 className="center">{t ? "Tournament results" : "Final standings"}</h2>
      <div className="podium">
        {[1, 0, 2].map((i) =>
          top[i] ? (
            <div key={top[i].id} className={`podium-step step-${i + 1}`}>
              <Avatar index={top[i].avatar} size={i === 0 ? 84 : 64} mood={i === 0 ? "excited" : "happy"} bob />
              <strong>{top[i].name}</strong>
              <span>{top[i].score} pts</span>
              <div className="step-block">{top[i].rank}</div>
            </div>
          ) : null,
        )}
      </div>
      {titles.length > 0 && (
        <section className="card">
          <h3>Awards</h3>
          <ul className="titles">
            {titles.map((t) => (
              <li key={t.key}>
                <Avatar index={byId[t.playerId]?.avatar ?? 0} size={32} />
                <div>
                  <strong>{t.title}</strong>
                  <span>
                    {byId[t.playerId]?.name} — {t.blurb}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card">
        <ol className="scoreboard">
          {ranked.map((p) => (
            <li key={p.id}>
              <span className="rank">{p.rank}</span>
              <Avatar index={p.avatar} size={28} />
              <span className="player-name">{p.name}</span>
              <strong>{p.score}</strong>
            </li>
          ))}
        </ol>
      </section>
      {isHost && (
        <div className="action-bar">
          <button className="btn big" onClick={() => room.act({ type: "toLobby" })}>
            Back to lobby
          </button>
        </div>
      )}
    </main>
  );
}
