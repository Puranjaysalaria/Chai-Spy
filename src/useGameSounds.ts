import { useEffect, useRef } from "react";
import type { View } from "../shared/protocol";
import { play } from "./sound";

const DRUMROLL_MS = 2200;

/** Plays sounds for things that happen in the game, by diffing successive views. */
export function useGameSounds(view: View | null): void {
  const prev = useRef<View | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (!view || !before || !view.meId) return; // no sounds for the first snapshot

    const me = view.meId;
    const present = (v: View) => v.players.filter((p) => p.connected && !p.left).length;
    if (present(view) > present(before) && view.mode === "lobby") play("join");

    const g = view.game;
    const pg = before.game;
    if (!g) return;
    const samePhase = pg && pg.id === g.id && pg.phase === g.phase;

    if (g.phase === "clues") {
      const myTurn = g.turnOrder[g.turnIndex] === me;
      const wasMyTurn = pg?.phase === "clues" && pg.turnOrder[pg.turnIndex] === me && pg.round === g.round;
      if (myTurn && !wasMyTurn) play("turn");
    }
    if (pg && pg.id === g.id && g.clues.length > pg.clues.length) play("submit");
    if (samePhase && g.phase === "vote" && g.voted.length > pg.voted.length) play("vote");
    if (pg && pg.id === g.id && g.phase === "chits" && g.chitsTaken.filter(Boolean).length > pg.chitsTaken.filter(Boolean).length)
      play("tap");

    if (!samePhase) {
      if (g.phase === "reveal") {
        play("drumroll");
        timers.current.push(setTimeout(() => play("reveal"), DRUMROLL_MS));
      }
      if (g.phase === "over" && g.winner) {
        const seated = g.seats.includes(me);
        const won = (g.winner === "impostor") === (me === g.impostorId);
        play(!seated ? "reveal" : won ? "win" : "lose");
      }
      if (g.phase === "chits" && pg?.id !== g.id) play("join");
    }
  }, [view]);
}
