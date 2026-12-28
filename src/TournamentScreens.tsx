import type { GameView, TournamentView } from "../shared/protocol";
import { Avatar } from "./avatars";
import { useCountdown } from "./net";
import type { Ctx } from "./RoomScreen";

/** "Table 2 · Game 1 of 3" or "The Final". */
export function TableBadge({ t, g }: { t: TournamentView; g: GameView }) {
  if (g.kind === "final") return <span className="table-badge final">🏆 The Final</span>;
  const table = t.tables.find((x) => x.id === g.tableId);
  if (!table) return null;
  const n = Math.min(t.gamesPerTable, table.gamesPlayed + (g.phase === "over" ? 0 : 1));
  return (
    <span className="table-badge">
      Table {g.tableId.slice(1)} · Game {n} of {t.gamesPerTable}
    </span>
  );
}

/** Mini leaderboard for one table (table points only). */
export function TableStandings({ ctx, t, players }: { ctx: Ctx; t: TournamentView; players: string[] }) {
  const k = t.qualifiersPerTable;
  const rows = players.slice().sort((a, b) => (t.tablePoints[b] ?? 0) - (t.tablePoints[a] ?? 0));
  return (
    <ol className="scoreboard">
      {rows.map((id, i) => {
        const p = ctx.byId[id];
        return (
          <li key={id} className={i < k ? "qualifying" : ""}>
            <span className="rank">{i + 1}</span>
            <Avatar index={p?.avatar ?? 0} size={28} mood={i < k ? "excited" : "happy"} />
            <span className="player-name">
              {p?.name}
              {id === ctx.meId && <em> (you)</em>}
            </span>
            <strong>{t.tablePoints[id] ?? 0}</strong>
          </li>
        );
      })}
    </ol>
  );
}

/** Progress of every table during the table stage. */
export function TablesProgress({ ctx, t }: { ctx: Ctx; t: TournamentView }) {
  return (
    <div className="card">
      <h3>All tables</h3>
      <ul className="tables-progress">
        {t.tables.map((x) => (
          <li key={x.id} className={x.id === t.myTableId ? "mine" : ""}>
            <span className="table-name">Table {x.id.slice(1)}</span>
            <span className="table-faces">
              {x.players.slice(0, 8).map((id) => (
                <Avatar key={id} index={ctx.byId[id]?.avatar ?? 0} size={22} />
              ))}
            </span>
            <span className="pips" aria-label={`${x.gamesPlayed} of ${t.gamesPerTable} games played`}>
              {Array.from({ length: t.gamesPerTable }, (_, i) => (
                <i key={i} className={i < x.gamesPlayed ? "on" : ""} />
              ))}
            </span>
            {x.done && <span className="tag">done</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Shown under a finished table game: countdown to the next game, or "table done". */
export function TableOverPanel({ ctx, g, t }: { ctx: Ctx; g: GameView; t: TournamentView }) {
  const left = useCountdown(g.deadline, ctx.room.offset);
  const table = t.tables.find((x) => x.id === g.tableId)!;
  const seated = g.seats.includes(ctx.meId);
  const ready = g.ready.includes(ctx.meId);
  return (
    <>
      <div className="card">
        <h3>Table {g.tableId.slice(1)} standings</h3>
        <TableStandings ctx={ctx} t={t} players={table.players} />
        <p className="hint" style={{ marginTop: 8 }}>
          Top {t.qualifiersPerTable} after {t.gamesPerTable} games reach the final.
        </p>
      </div>
      {table.done ? (
        <>
          <div className="notice center">Your table is finished! Waiting for the other tables…</div>
          <TablesProgress ctx={ctx} t={t} />
        </>
      ) : (
        <div className="action-bar">
          {seated && (
            <button className="btn primary big" disabled={ready} onClick={() => ctx.room.act({ type: "ready" })}>
              {ready ? `Ready! (${g.ready.length}/${g.seats.length})` : "Ready for the next game"}
            </button>
          )}
          {left !== null && <p className="hint">Next game starts in {left}s</p>}
        </div>
      )}
    </>
  );
}

/** Finalists announced; final starts after a countdown. */
export function QualifyScreen({ ctx }: { ctx: Ctx }) {
  const t = ctx.view.tournament!;
  const left = useCountdown(t.deadline, ctx.room.offset);
  const inFinal = t.finalists.includes(ctx.meId);
  const tableOf = (id: string) => t.tables.find((x) => x.players.includes(id))?.id.slice(1);
  return (
    <main className="screen center">
      <h2>{inFinal ? "You made the final! 🎉" : "The finalists"}</h2>
      <p className="hint">
        {inFinal ? "One game decides the champion." : "You'll watch the final and predict the impostor for a crowd point."}
      </p>
      <div className="finalists">
        {t.finalists.map((id, i) => (
          <div key={id} className="finalist" style={{ animationDelay: `${i * 120}ms` }}>
            <Avatar index={ctx.byId[id]?.avatar ?? 0} size={64} mood="excited" bob />
            <strong>{ctx.byId[id]?.name}</strong>
            <small>
              Table {tableOf(id)} · {t.tablePoints[id] ?? 0} pts
            </small>
            {t.byDraw.includes(id) && <span className="tag accent">won the draw</span>}
          </div>
        ))}
      </div>
      {t.byDraw.length > 0 && <p className="hint">Ties on points were settled by a random draw.</p>}
      <div className="action-bar">
        {left !== null && <p className="countdown-big">Final starts in {left}s</p>}
        {ctx.isHost && (
          <button className="btn primary big" onClick={() => ctx.room.act({ type: "startFinal" })}>
            Start the final now
          </button>
        )}
      </div>
    </main>
  );
}

/** Watchers predict who the final's impostor is. */
export function PredictCard({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const t = ctx.view.tournament!;
  if (t.canPredict)
    return (
      <div className="card bet-card">
        <strong>Predict the impostor (+1 crowd point)</strong>
        <div className="bet-row">
          {g.seats.map((id) => (
            <button key={id} className="bet-chip" onClick={() => ctx.room.act({ type: "predict", targetId: id })}>
              <Avatar index={ctx.byId[id]?.avatar ?? 0} size={28} />
              <span>{ctx.byId[id]?.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  if (t.myPrediction && g.phase !== "over")
    return (
      <div className="notice">
        You predicted <strong>{ctx.byId[t.myPrediction]?.name}</strong>. {t.predictionsIn} predictions in.
      </div>
    );
  return null;
}

/** Under the final's game-over card: champion, crowd results, countdown to the podium. */
export function FinalOverPanel({ ctx, g }: { ctx: Ctx; g: GameView }) {
  const t = ctx.view.tournament!;
  const left = useCountdown(t.deadline, ctx.room.offset);
  const champ = t.standings[0] ? ctx.byId[t.standings[0]] : null;
  const myPrediction = t.predictions?.[ctx.meId];
  const correct = t.predictions ? Object.values(t.predictions).filter((s) => s === g.impostorId).length : 0;
  return (
    <>
      {champ && (
        <div className="card center champion">
          <span className="label">Champion</span>
          <Avatar index={champ.avatar} size={84} mood="excited" bob />
          <h2>{champ.name}</h2>
        </div>
      )}
      {t.predictions && (
        <div className="card center">
          <p>
            {correct} of {Object.keys(t.predictions).length} watchers predicted the impostor.
          </p>
          {myPrediction && (
            <p className="points">{myPrediction === g.impostorId ? "You called it! +1 crowd point" : "Your prediction missed."}</p>
          )}
        </div>
      )}
      <div className="action-bar">
        {left !== null && <p className="hint">Podium in {left}s</p>}
        {ctx.isHost && (
          <button className="btn primary big" onClick={() => ctx.room.act({ type: "finish" })}>
            Show the podium
          </button>
        )}
      </div>
    </>
  );
}
