import { useEffect, useState } from "react";
import { CHARACTERS, Character, type Mood } from "./characters";
import { BallotBox, Drum, Stamp } from "./fx";

export const AVATARS = CHARACTERS.map((c) => ({ name: c.name }));
export type { Mood };

/** A player's chai-time character inside a soft round badge. */
export function Avatar({
  index,
  size = 40,
  mood = "happy",
  className = "",
  bob = false,
  masked = false,
}: {
  index: number;
  size?: number;
  mood?: Mood;
  className?: string;
  bob?: boolean;
  masked?: boolean;
}) {
  return (
    <span className={`avatar ${bob ? "bob" : ""} ${className}`} style={{ width: size, height: size }}>
      <Character index={index} size={size} mood={mood} masked={masked} />
    </span>
  );
}

const MOODS: Mood[] = ["happy", "excited", "thinking", "smug", "sad", "caught", "sleepy"];

/** /cast: every character in every mood, for design review. */
export function CastGallery() {
  const [votes, setVotes] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setVotes((v) => (v + 1) % 7), 1400);
    return () => clearInterval(t);
  }, []);
  return (
    <main className="screen">
      <h2>The cast</h2>
      <section className="card center" style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center" }}>
        <BallotBox count={votes} total={6} />
        <Drum />
        <span className="reveal-hero">
          <Avatar index={3} size={110} mood="caught" masked />
          <Stamp tone="danger">Impostor!</Stamp>
        </span>
      </section>
      {CHARACTERS.map((c, i) => (
        <section key={c.name} className="card">
          <h3>{c.name}</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {MOODS.map((m) => (
              <figure key={m} style={{ margin: 0, textAlign: "center", fontSize: 11 }}>
                <Character index={i} size={64} mood={m} />
                <figcaption>{m}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
