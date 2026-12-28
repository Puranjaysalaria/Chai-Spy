// Placeholder avatars for the plain-UI milestone. Replaced by original SVG characters in M3.

export const AVATARS = [
  { name: "Cutting Chai", emoji: "☕" },
  { name: "Kettle", emoji: "🫖" },
  { name: "Biscuit", emoji: "🍪" },
  { name: "Samosa", emoji: "🥟" },
  { name: "Rusk", emoji: "🍞" },
  { name: "Jalebi", emoji: "🍥" },
  { name: "Vada Pav", emoji: "🍔" },
  { name: "Glass Tumbler", emoji: "🥛" },
  { name: "Sugar Bowl", emoji: "🍬" },
  { name: "Mathri", emoji: "🥨" },
];

export function Avatar({ index, size = 40 }: { index: number; size?: number; mood?: string }) {
  const a = AVATARS[index] ?? AVATARS[0];
  return (
    <span className="avatar" style={{ fontSize: size * 0.7, width: size, height: size }} aria-label={a.name} role="img">
      {a.emoji}
    </span>
  );
}
