import { useEffect, useState } from "react";
import type { GameView } from "../shared/protocol";
import { CHIT_MS, GUESS_MS, MAX_CLUE, PEEK_MS, REVEAL_MS, VOTE_MS } from "../shared/engine";
import { Avatar } from "./avatars";
import { BallotBox, Confetti, Drum, PaperChit, Stamp } from "./fx";
import { useCountdown } from "./net";
import type { Ctx } from "./RoomScreen";
import { FinalOverPanel, PredictCard, TableBadge, TableOverPanel, TablesProgress } from "./TournamentScreens";

const DRUMROLL_MS = 2200;

export function GameScreen({ ctx }: { ctx: Ctx }) {
  const g = ctx.view.game!;
  const amOut = g.out.includes(ctx.meId);
  const amGone = g.gone.includes(ctx.meId);

  let screen: React.ReactNode;
  switch (g.phase) {
    case "chits":
      screen = <Chits ctx={ctx} g={g} />;
      break;
    case "peek":
      screen = <Peek ctx={ctx} g={g} />;
      break;
    case "clues":
      screen = <Clues ctx={ctx} g={g} />;
      break;
    case "discuss":
      screen = <Discuss ctx={ctx} g={g} />;
      break;
    case "vote":
      screen = <Vote ctx={ctx} g={g} />;
      break;
    case "reveal":
      screen = <Reveal ctx={ctx} g={g} />;
      break;
    case "guess":
      screen = <Guess ctx={ctx} g={g} />;
      break;
    case "over":
      screen = <Over ctx={ctx} g={g} />;
      break;
  }

  return (
    <main className="screen game">
      <GameHeader ctx={ctx} g={g} />
      {ctx.view.watching && g.phase !== "over" && (
        <div className="notice">
          {g.kind === "final"
            ? "You're watching the final."
            : g.kind === "table"
              ? `Tournament in progress. You're watching Table ${g.tableId.slice(1)}.`
              : "You're watching this game. You'll be dealt in next game."}
        </div>
      )}
      {g.kind === "final" && !g.seats.includes(ctx.meId) && <PredictCard ctx={ctx} g={g} />}
      {amGone && g.phase !== "over" && <div className="notice">You left this game. Watching until it ends.</div>}
      {amOut && g.canBet && g.phase !== "reveal" && <BetCard ctx={ctx} g={g} />}
      {amOut && !g.canBet && g.myBet && g.phase !== "over" && (
        <div className="notice">You bet on {ctx.byId[g.myBet]?.name}. Fingers crossed.</div>
      )}
      {screen}
      {ctx.view.watching && g.kind === "table" && ctx.view.tournament && <TablesProgress ctx={ctx} t={ctx.view.tournament} />}
    </main>
  );
}

function phaseSeconds(ctx: Ctx, g: GameView): number {
  const s = ctx.view.settings;
  const table: Record<string, number> = {
    chits: CHIT_MS / 1000,
    peek: PEEK_MS / 1000,
    clues: s.clueSeconds,
    discuss: s.discussSeconds,
    vote: VOTE_MS / 1000,
    guess: GUESS_MS / 1000,
  };
  return table[g.phase] ?? 30;
}

function GameHeader({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const left = useCountdown(g.deadline, ctx.room.offset);
  const total = phaseSeconds(ctx, g);
  const labels: Record<string, string> = {
    chits: "Pick a chit",
    peek: "Peek",
    clues: `Round ${g.round} · Clues`,
    discuss: `Round ${g.round} · Discuss`,
    vote: `Round ${g.round} · Vote`,
    reveal: "Reveal",
    guess: "Last chance",
    over: "Game over",
  };
  const showPeek = g.myRole && ["clues", "discuss", "vote"].includes(g.phase);
  const t = ctx.view.tournament;
  return (
    <div className="game-header">
      <div>
        {t && <TableBadge t={t} g={g} />}
        <div className="phase-label">{labels[g.phase]}</div>
        <div className="category">
          Category: <b>{g.category}</b>
        </div>
      </div>
      {showPeek && <MiniPeek g={g} />}
      {left !== null && g.phase !== "reveal" && (
        <div
          className={`timer ${left <= 5 ? "urgent" : ""}`}
          style={{ "--p": Math.min(1, left / total) } as React.CSSProperties}
          role="timer"
          aria-label={`${left} seconds left`}
        >
          <span>{left}</span>
        </div>
      )}
    </div>
  );
}

// ---------- chits ----------

function Chits({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const seated = g.seats.includes(ctx.meId);
  return (
    <section className="center">
      <h2>{g.myChit === null && seated ? "Pick a chit" : "Waiting for everyone…"}</h2>
      <p className="hint">One of these hides the impostor.</p>
      <div className="chits">
        {g.chitsTaken.map((taken, i) => (
          <PaperChit
            key={i}
            index={i}
            taken={taken}
            mine={g.myChit === i}
            avatar={ctx.byId[ctx.meId]?.avatar ?? 0}
            disabled={!seated || taken || g.myChit !== null}
            onPick={() => ctx.room.act({ type: "pickChit", index: i })}
          />
        ))}
      </div>
    </section>
  );
}

// ---------- peek ----------

function RoleCard({ g }: { g: GameView }) {
  if (g.myRole === "impostor")
    return (
      <div className="role-card impostor">
        <span className="label">You are the</span>
        <strong className="role-word">Impostor</strong>
        <span>Category: {g.category}</span>
        <small>Blend in. Listen closely.</small>
      </div>
    );
  return (
    <div className="role-card">
      <span className="label">The secret word is</span>
      <strong className="role-word">{g.word}</strong>
      <span>Category: {g.category}</span>
    </div>
  );
}

function useHold() {
  const [held, setHeld] = useState(false);
  const on = (e: React.PointerEvent) => {
    e.preventDefault();
    setHeld(true);
  };
  const off = () => setHeld(false);
  return {
    held,
    handlers: {
      onPointerDown: on,
      onPointerUp: off,
      onPointerLeave: off,
      onPointerCancel: off,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

function Peek({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const { held, handlers } = useHold();
  const [peeked, setPeeked] = useState(false);
  useEffect(() => {
    if (held) setPeeked(true);
  }, [held]);
  if (!g.myRole) return <WaitingFor ctx={ctx} ids={g.alive.filter((id) => !g.ready.includes(id))} what="to peek" />;
  const ready = g.ready.includes(ctx.meId);
  return (
    <section className="center stack">
      <button className="peek-pad" {...handlers} aria-label="Hold to see your word">
        {held ? (
          <RoleCard g={g} />
        ) : (
          <span className="peek-cover">
            <span className="finger" aria-hidden>
              👆
            </span>
            Hold to peek
          </span>
        )}
      </button>
      <p className="hint">Cover your screen. Let go to hide.</p>
      {ready ? (
        <WaitingFor ctx={ctx} ids={g.alive.filter((id) => !g.ready.includes(id))} what="to peek" />
      ) : (
        <button className="btn primary big" disabled={!peeked} onClick={() => ctx.room.act({ type: "ready" })}>
          {peeked ? "Got it" : "Peek first"}
        </button>
      )}
    </section>
  );
}

function MiniPeek({ g }: { g: GameView }) {
  const { held, handlers } = useHold();
  return (
    <button className="mini-peek" {...handlers}>
      {held ? (g.myRole === "impostor" ? "Impostor" : g.word) : "Hold to peek"}
    </button>
  );
}

// ---------- clues ----------

function ClueBoard({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const rounds = [...new Set(g.clues.map((c) => c.round))].sort((a, b) => b - a);
  if (rounds.length === 0) return null;
  return (
    <div className="clue-board">
      {rounds.map((r) => (
        <div key={r}>
          {rounds.length > 1 && <div className="label">Round {r}</div>}
          <ul>
            {g.clues
              .filter((c) => c.round === r)
              .map((c, i) => {
                const p = ctx.byId[c.playerId];
                return (
                  <li key={i} className={c.passed ? "passed" : ""}>
                    <Avatar index={p?.avatar ?? 0} size={28} />
                    <span className="player-name">{p?.name}</span>
                    <span className="clue-text">{c.passed ? "passed" : (c.text ?? "🗣 said it")}</span>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Clues({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const current = g.turnOrder[g.turnIndex];
  const mine = current === ctx.meId;
  const p = ctx.byId[current];
  const [text, setText] = useState("");
  const typed = ctx.view.settings.clueMode === "typed";
  useEffect(() => setText(""), [g.turnIndex, g.round]);

  return (
    <section className="stack">
      <TurnStrip ctx={ctx} g={g} />
      {mine ? (
        <div className="card your-turn center">
          <Avatar index={ctx.byId[ctx.meId]?.avatar ?? 0} size={64} mood="excited" bob />
          <h2>Your turn!</h2>
          {typed ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) ctx.room.act({ type: "clue", text: text.trim() });
              }}
            >
              <input
                className="input"
                autoFocus
                maxLength={MAX_CLUE}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="One short clue"
                enterKeyHint="send"
              />
              <button className="btn primary big" type="submit" disabled={!text.trim()}>
                Submit clue
              </button>
            </form>
          ) : (
            <>
              <p>Say your clue out loud, then tap.</p>
              <button className="btn primary big" onClick={() => ctx.room.act({ type: "clue" })}>
                I said it
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="card center">
          <Avatar index={p?.avatar ?? 0} size={72} mood="thinking" bob />
          <h3>{p?.name ?? "…"} is giving a clue</h3>
          <p className="hint">{ctx.view.settings.clueMode === "spoken" ? "Listen closely…" : "Watch the board…"}</p>
        </div>
      )}
      <ClueBoard ctx={ctx} g={g} />
    </section>
  );
}

function TurnStrip({ ctx, g }: { ctx: Ctx; g: GameView }) {
  return (
    <ol className="turn-strip" aria-label="Turn order">
      {g.turnOrder.map((id, i) => (
        <li key={id} className={`${i === g.turnIndex ? "now" : ""} ${i < g.turnIndex ? "done" : ""} ${g.alive.includes(id) ? "" : "gone"}`}>
          <Avatar index={ctx.byId[id]?.avatar ?? 0} size={32} />
        </li>
      ))}
    </ol>
  );
}

// ---------- discuss ----------

function Discuss({ ctx, g }: { ctx: Ctx; g: GameView }) {
  return (
    <section className="stack">
      <div className="card center">
        <h2>Discuss!</h2>
        <p>Who sounded suspicious? Talk it out.</p>
        {g.tieStreak === 1 && <p className="warn">Last vote was a tie. Another tie and the impostor wins!</p>}
      </div>
      <ClueBoard ctx={ctx} g={g} />
      <div className="action-bar">
        {g.alive.includes(ctx.meId) && (
          <button
            className="btn primary big"
            disabled={g.ready.includes(ctx.meId)}
            onClick={() => ctx.room.act({ type: "ready" })}
          >
            {g.ready.includes(ctx.meId) ? `Ready (${g.ready.length}/${g.alive.length})` : "Ready to vote"}
          </button>
        )}
        {ctx.isHost && g.seats.includes(ctx.meId) && (
          <button className="btn small" onClick={() => ctx.room.act({ type: "skipDiscussion" })}>
            Host: start the vote now
          </button>
        )}
      </div>
    </section>
  );
}

// ---------- vote ----------

function Vote({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const [choice, setChoice] = useState<string | null>(null);
  const canVote = g.alive.includes(ctx.meId);
  const waiting = g.alive.filter((id) => !g.voted.includes(id));

  if (!canVote || g.myVote)
    return (
      <section className="center stack">
        <BallotBox count={g.voted.length} total={g.alive.length} />
        {g.myVote && <p>Your vote is in. It stays secret.</p>}
        <WaitingFor ctx={ctx} ids={waiting} what="to vote" />
      </section>
    );

  return (
    <section className="stack">
      <h2 className="center">Who is the impostor?</h2>
      <p className="hint center">Your vote is secret.</p>
      <div className="vote-grid">
        {g.alive
          .filter((id) => id !== ctx.meId)
          .map((id) => {
            const p = ctx.byId[id];
            return (
              <button
                key={id}
                className={`vote-card ${choice === id ? "selected" : ""}`}
                onClick={() => setChoice(id)}
                aria-pressed={choice === id}
              >
                <Avatar index={p?.avatar ?? 0} size={48} />
                <span>{p?.name}</span>
                {g.voted.includes(id) && <small className="muted">voted</small>}
              </button>
            );
          })}
      </div>
      <div className="action-bar">
        <button
          className="btn primary big"
          disabled={!choice}
          onClick={() => choice && ctx.room.act({ type: "vote", targetId: choice })}
        >
          {choice ? `Vote ${ctx.byId[choice]?.name}` : "Pick someone"}
        </button>
      </div>
    </section>
  );
}

// ---------- reveal ----------

function Reveal({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const r = g.reveal!;
  const start = (g.deadline ?? 0) - REVEAL_MS;
  const [, force] = useState(0);
  const elapsed = Date.now() + ctx.room.offset - start;
  useEffect(() => {
    if (elapsed >= DRUMROLL_MS) return;
    const t = setTimeout(() => force((n) => n + 1), DRUMROLL_MS - elapsed);
    return () => clearTimeout(t);
  }, [elapsed]);

  if (elapsed < DRUMROLL_MS)
    return (
      <section className="center stack drumroll-screen">
        <Drum />
        <h2>The votes are in…</h2>
        <div className="suspects">
          {g.alive.concat(r.removedId && !g.alive.includes(r.removedId) ? [r.removedId] : []).map((id) => (
            <Avatar key={id} index={ctx.byId[id]?.avatar ?? 0} size={44} mood="caught" className="nervous" />
          ))}
        </div>
      </section>
    );

  const p = r.removedId ? ctx.byId[r.removedId] : null;
  const tied = Object.entries(r.tally).filter(([, n]) => n === Math.max(0, ...Object.values(r.tally))).map(([id]) => id);
  return (
    <section className="center stack">
      {r.kind === "tie" && (
        <>
          <div className="reveal-hero">
            {tied.slice(0, 3).map((id) => (
              <Avatar key={id} index={ctx.byId[id]?.avatar ?? 0} size={72} mood="thinking" className="shrug" />
            ))}
            <Stamp tone="ink">Tie</Stamp>
          </div>
          <h2>It's a tie!</h2>
          <p>Nobody leaves the table.</p>
          {g.tieStreak >= 2 ? (
            <p className="warn">Two ties in a row… the impostor wins!</p>
          ) : (
            <p className="warn">Another tie and the impostor wins.</p>
          )}
        </>
      )}
      {r.kind === "insider" && p && (
        <>
          <div className="reveal-hero">
            <Avatar index={p.avatar} size={110} mood="sad" />
            <Stamp tone="ink">Innocent</Stamp>
          </div>
          <h2>{p.name} was not the impostor!</h2>
          <p>{p.id === ctx.meId ? "You're out, but you can still bet." : "They're out. The impostor is still among you."}</p>
        </>
      )}
      {r.kind === "impostor" && p && (
        <>
          <div className="reveal-hero unmasking">
            <Avatar index={p.avatar} size={120} mood="caught" masked />
            <Stamp tone="danger">Impostor!</Stamp>
          </div>
          <h2>{p.name} is the impostor!</h2>
          <p>But they get one guess to steal the win…</p>
        </>
      )}
      <Tally ctx={ctx} tally={r.tally} />
    </section>
  );
}

function Tally({ ctx, tally }: { ctx: Ctx; tally: Record<string, number> }) {
  const rows = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  if (rows.length === 0) return <p className="hint">Nobody voted.</p>;
  return (
    <ul className="tally">
      {rows.map(([id, n]) => (
        <li key={id}>
          <Avatar index={ctx.byId[id]?.avatar ?? 0} size={24} />
          <span className="player-name">{ctx.byId[id]?.name}</span>
          <span className="dots" aria-label={`${n} votes`}>
            {"●".repeat(n)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- guess ----------

function Guess({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const imp = g.impostorId ? ctx.byId[g.impostorId] : null;
  if (g.myRole !== "impostor")
    return (
      <section className="center stack">
        <Avatar index={imp?.avatar ?? 0} size={96} mood="thinking" bob />
        <h2>{imp?.name} is guessing the word…</h2>
        <p className="hint">If they get it right, they steal the win.</p>
      </section>
    );
  return (
    <section className="stack">
      <h2 className="center">Caught! Guess the word to steal the win</h2>
      <p className="hint center">Category: {g.category}</p>
      <div className="guess-grid">
        {g.guessOptions.map((w) => (
          <button key={w} className="btn big" onClick={() => ctx.room.act({ type: "guess", word: w })}>
            {w}
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------- bet ----------

function BetCard({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const suspects = g.seats.filter((id) => id !== ctx.meId && !g.out.includes(id) && !g.gone.includes(id));
  return (
    <div className="card bet-card">
      <strong>You're out! Bet once on the impostor (+1 if right)</strong>
      <div className="bet-row">
        {suspects.map((id) => (
          <button key={id} className="bet-chip" onClick={() => ctx.room.act({ type: "bet", targetId: id })}>
            <Avatar index={ctx.byId[id]?.avatar ?? 0} size={28} />
            <span>{ctx.byId[id]?.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- game over ----------

const END_TEXT: Record<string, string> = {
  guessed: "The impostor was caught but guessed the word!",
  caught: "The impostor was caught and missed the guess.",
  "two-left": "Only two players were left.",
  "two-ties": "Two tied votes in a row.",
  "impostor-left": "The impostor left the game.",
  cancelled: "Not enough players left. Game cancelled.",
};

function Over({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const imp = g.impostorId ? ctx.byId[g.impostorId] : null;
  const myPoints = g.points[ctx.meId] ?? 0;
  const iWon =
    (g.winner === "impostor" && ctx.meId === g.impostorId) ||
    (g.winner === "insiders" && g.seats.includes(ctx.meId) && ctx.meId !== g.impostorId);
  const scores = [...ctx.view.players].filter((p) => !p.left).sort((a, b) => b.score - a.score);

  return (
    <section className="stack">
      {iWon && <Confetti />}
      <div className="card center">
        <h2 className="winner-banner">
          {g.winner === "impostor" ? "Impostor wins!" : g.winner === "insiders" ? "Insiders win!" : "Game cancelled"}
        </h2>
        <p>{g.endReason && END_TEXT[g.endReason]}</p>
        {imp && (
          <div className="unmask">
            <span className="reveal-hero small unmasking">
              <Avatar index={imp.avatar} size={72} mood={g.winner === "impostor" ? "smug" : "caught"} masked />
            </span>
            <span>
              <strong>{imp.name}</strong> was the impostor
            </span>
          </div>
        )}
        <p>
          The word was <strong>{g.word}</strong>
          {g.guess && g.guess !== g.word && <> (they guessed {g.guess})</>}
        </p>
        {g.seats.includes(ctx.meId) && (
          <p className="points">{myPoints > 0 ? `+${myPoints} points for you${iWon ? " 🎉" : ""}` : "No points this time"}</p>
        )}
      </div>

      {g.bets && Object.keys(g.bets).length > 0 && (
        <div className="card">
          <h3>Bets</h3>
          <ul className="plain">
            {Object.entries(g.bets).map(([who, on]) => (
              <li key={who}>
                {ctx.byId[who]?.name} bet on {ctx.byId[on]?.name} {on === g.impostorId ? "✓ +1" : "✗"}
              </li>
            ))}
          </ul>
        </div>
      )}

      {g.kind === "table" && ctx.view.tournament && <TableOverPanel ctx={ctx} g={g} t={ctx.view.tournament} />}
      {g.kind === "final" && ctx.view.tournament && <FinalOverPanel ctx={ctx} g={g} />}

      {g.kind === "casual" && (
      <div className="card">
        <h3>Scores</h3>
        <ol className="scoreboard">
          {scores.map((p) => (
            <li key={p.id}>
              <Avatar index={p.avatar} size={28} />
              <span className="player-name">{p.name}</span>
              {g.points[p.id] ? <span className="delta">+{g.points[p.id]}</span> : null}
              <strong>{p.score}</strong>
            </li>
          ))}
        </ol>
      </div>
      )}

      {g.kind !== "casual" ? null : ctx.isHost ? (
        <div className="action-bar stack">
          <button className="btn primary big" onClick={() => ctx.room.act({ type: "start" })}>
            Play again
          </button>
          <div className="row">
            <button className="btn" onClick={() => ctx.room.act({ type: "toLobby" })}>
              Lobby
            </button>
            <button className="btn" onClick={() => ctx.room.act({ type: "finish" })}>
              End &amp; podium
            </button>
          </div>
        </div>
      ) : (
        <p className="hint center">Waiting for the host…</p>
      )}
    </section>
  );
}

// ---------- shared ----------

function WaitingFor({ ctx, ids, what }: { ctx: Ctx; ids: string[]; what: string }) {
  if (ids.length === 0) return null;
  return (
    <div className="waiting">
      <span className="hint">Waiting for {ids.length === 1 ? ctx.byId[ids[0]]?.name : `${ids.length} players`} {what}</span>
      <div className="waiting-avatars">
        {ids.map((id) => (
          <Avatar key={id} index={ctx.byId[id]?.avatar ?? 0} size={28} />
        ))}
      </div>
    </div>
  );
}
