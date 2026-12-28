import { CHARACTERS, Character, type Mood } from "./characters";

export const AVATARS = CHARACTERS.map((c) => ({ name: c.name }));
export type { Mood };

/** A player's chai-time character inside a soft round badge. */
export function Avatar({
  index,
  size = 40,
  mood = "happy",
  className = "",
  bob = false,
}: {
  index: number;
  size?: number;
  mood?: Mood;
  className?: string;
  bob?: boolean;
}) {
  return (
    <span className={`avatar ${bob ? "bob" : ""} ${className}`} style={{ width: size, height: size }}>
      <Character index={index} size={size} mood={mood} />
    </span>
  );
}

const MOODS: Mood[] = ["happy", "excited", "thinking", "smug", "sad", "caught", "sleepy"];

/** /cast: every character in every mood, for design review. */
export function CastGallery() {
  return (
    <main className="screen">
      <h2>The cast</h2>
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
