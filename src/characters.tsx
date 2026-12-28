// Ten original chai-time characters, drawn as inline SVG.
// Every character shares one <Face> so moods read the same across the cast.

import type { ReactNode } from "react";

export type Mood = "happy" | "sad" | "caught" | "smug" | "thinking" | "excited" | "sleepy";

const INK = "#2B2118";
const SW = 3; // outline width
const BLUSH = "#F49A8C";

interface Character {
  name: string;
  body: ReactNode;
  face: { x: number; y: number; s: number };
}

function Face({ x, y, s, mood }: { x: number; y: number; s: number; mood: Mood }) {
  const ex = 9 * s; // eye offset from centre
  const eyes = (() => {
    switch (mood) {
      case "caught":
        return (
          <>
            <circle cx={x - ex} cy={y} r={4.6 * s} fill="#fff" stroke={INK} strokeWidth={2} />
            <circle cx={x + ex} cy={y} r={4.6 * s} fill="#fff" stroke={INK} strokeWidth={2} />
            <circle cx={x - ex} cy={y} r={1.9 * s} fill={INK} />
            <circle cx={x + ex} cy={y} r={1.9 * s} fill={INK} />
          </>
        );
      case "smug":
        return (
          <>
            <path d={`M${x - ex - 4 * s} ${y} h${8 * s}`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            <path d={`M${x + ex - 4 * s} ${y} h${8 * s}`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            <path d={`M${x - ex - 3 * s} ${y + 0.5} a${3 * s} ${2.6 * s} 0 0 0 ${6 * s} 0`} fill={INK} />
            <path d={`M${x + ex - 3 * s} ${y + 0.5} a${3 * s} ${2.6 * s} 0 0 0 ${6 * s} 0`} fill={INK} />
          </>
        );
      case "excited":
        return (
          <>
            <path d={`M${x - ex - 4 * s} ${y + 1.5 * s} q${4 * s} ${-6 * s} ${8 * s} 0`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            <path d={`M${x + ex - 4 * s} ${y + 1.5 * s} q${4 * s} ${-6 * s} ${8 * s} 0`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
          </>
        );
      case "sleepy":
        return (
          <>
            <path d={`M${x - ex - 4 * s} ${y} q${4 * s} ${4 * s} ${8 * s} 0`} fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
            <path d={`M${x + ex - 4 * s} ${y} q${4 * s} ${4 * s} ${8 * s} 0`} fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          </>
        );
      case "thinking": {
        const dx = 1.6 * s;
        return (
          <>
            <ellipse cx={x - ex + dx} cy={y - 1.2 * s} rx={2.6 * s} ry={3.3 * s} fill={INK} />
            <ellipse cx={x + ex + dx} cy={y - 1.2 * s} rx={2.6 * s} ry={3.3 * s} fill={INK} />
            <circle cx={x - ex + dx + 0.9 * s} cy={y - 2.4 * s} r={0.9 * s} fill="#fff" />
            <circle cx={x + ex + dx + 0.9 * s} cy={y - 2.4 * s} r={0.9 * s} fill="#fff" />
          </>
        );
      }
      default:
        return (
          <>
            <ellipse cx={x - ex} cy={y} rx={2.7 * s} ry={3.4 * s} fill={INK} />
            <ellipse cx={x + ex} cy={y} rx={2.7 * s} ry={3.4 * s} fill={INK} />
            <circle cx={x - ex + 0.9 * s} cy={y - 1.2 * s} r={1 * s} fill="#fff" />
            <circle cx={x + ex + 0.9 * s} cy={y - 1.2 * s} r={1 * s} fill="#fff" />
          </>
        );
    }
  })();

  const brows =
    mood === "sad" ? (
      <>
        <path d={`M${x - ex - 4 * s} ${y - 6 * s} l${7 * s} ${-2.5 * s}`} stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        <path d={`M${x + ex + 4 * s} ${y - 6 * s} l${-7 * s} ${-2.5 * s}`} stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
      </>
    ) : mood === "thinking" ? (
      <path d={`M${x + ex - 4 * s} ${y - 7 * s} q${4 * s} ${-3 * s} ${8 * s} 0`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
    ) : null;

  const my = y + 9 * s;
  const mouth = (() => {
    switch (mood) {
      case "sad":
        return <path d={`M${x - 5 * s} ${my + 2 * s} q${5 * s} ${-5 * s} ${10 * s} 0`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />;
      case "caught":
        return <ellipse cx={x} cy={my + 1 * s} rx={3.4 * s} ry={4.2 * s} fill={INK} />;
      case "smug":
        return <path d={`M${x - 4 * s} ${my} q${5 * s} ${4 * s} ${9 * s} ${-3 * s}`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />;
      case "thinking":
        return <path d={`M${x - 4 * s} ${my} q${2 * s} ${-2 * s} ${4 * s} 0 t${4 * s} 0`} fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />;
      case "excited":
        return (
          <path d={`M${x - 6 * s} ${my - 1 * s} h${12 * s} a${6 * s} ${6 * s} 0 0 1 ${-12 * s} 0 z`} fill={INK} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
        );
      case "sleepy":
        return <circle cx={x} cy={my} r={2 * s} fill={INK} />;
      default:
        return <path d={`M${x - 5 * s} ${my - 1 * s} q${5 * s} ${5 * s} ${10 * s} 0`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />;
    }
  })();

  return (
    <g className="face">
      {brows}
      {eyes}
      {mood !== "caught" && (
        <>
          <ellipse cx={x - ex - 5 * s} cy={y + 6 * s} rx={3.6 * s} ry={2.2 * s} fill={BLUSH} opacity={0.55} />
          <ellipse cx={x + ex + 5 * s} cy={y + 6 * s} rx={3.6 * s} ry={2.2 * s} fill={BLUSH} opacity={0.55} />
        </>
      )}
      {mouth}
      {mood === "caught" && (
        <path d={`M${x + ex + 9 * s} ${y - 8 * s} q${3 * s} ${5 * s} 0 ${7 * s} q${-3 * s} ${-2 * s} 0 ${-7 * s} z`} fill="#8FD3F4" stroke={INK} strokeWidth={1.6} />
      )}
    </g>
  );
}

function SpyMask({ x, y, s }: { x: number; y: number; s: number }) {
  const k = 0.4 * s;
  return (
    <g className="spy-mask">
      <g transform={`translate(${x - 50 * k} ${y - 21 * k}) scale(${k})`}>
        <path d="M6 14 Q50 2 94 14 Q98 30 80 34 Q64 36 56 24 Q50 20 44 24 Q36 36 20 34 Q2 30 6 14 Z" fill={INK} />
        <ellipse cx={28} cy={21} rx={9} ry={6} fill="#FFF8EC" />
        <ellipse cx={72} cy={21} rx={9} ry={6} fill="#FFF8EC" />
        <circle cx={29} cy={22} r={3.2} fill={INK} />
        <circle cx={71} cy={22} r={3.2} fill={INK} />
      </g>
    </g>
  );
}

const line = { stroke: INK, strokeWidth: SW, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

function jalebiSpiral(): string {
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * Math.PI * 4.2;
    const r = 15 + t * 2.3;
    pts.push(`${(50 + r * Math.cos(t + 1.2)).toFixed(1)} ${(54 + r * Math.sin(t + 1.2)).toFixed(1)}`);
  }
  return `M${pts.join(" L")}`;
}
const JALEBI = jalebiSpiral();

export const CHARACTERS: Character[] = [
  {
    name: "Cutting Chai",
    face: { x: 50, y: 63, s: 1 },
    body: (
      <>
        <path className="steam" d="M42 22 c-5 -3 5 -6 0 -9 c-5 -3 5 -6 0 -9 M56 22 c-5 -3 5 -6 0 -9 c-5 -3 5 -6 0 -9" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" opacity={0.4} />
        <path d="M26 28 H74 L67 87 Q66 92 61 92 H39 Q34 92 33 87 Z" fill="#FFF8EC" {...line} />
        <path d="M28.6 42 Q39 37 50 42 T71.4 42 L67 87 Q66 92 61 92 H39 Q34 92 33 87 Z" fill="#C9763A" />
        <path d="M28.6 42 Q39 37 50 42 T71.4 42" fill="none" stroke={INK} strokeWidth={2.2} />
        <path d="M26 28 H74 L67 87 Q66 92 61 92 H39 Q34 92 33 87 Z" fill="none" {...line} />
        <path d="M33 32 L36 84" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      </>
    ),
  },
  {
    name: "Kettle",
    face: { x: 52, y: 62, s: 1 },
    body: (
      <>
        <path d="M34 40 Q50 8 66 40" fill="none" stroke={INK} strokeWidth={8} strokeLinecap="round" />
        <path d="M34 40 Q50 8 66 40" fill="none" stroke="#9A6234" strokeWidth={3.5} strokeLinecap="round" />
        <path d="M24 58 Q8 54 9 36 L16 35 Q17 48 27 50" fill="#D9614C" {...line} />
        <ellipse cx={51} cy={62} rx={31} ry={27} fill="#D9614C" {...line} />
        <ellipse cx={51} cy={37} rx={15} ry={5} fill="#F08C78" {...line} />
        <circle cx={51} cy={30} r={4} fill="#F08C78" {...line} />
        <path d="M30 52 Q33 44 40 41" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.6} />
      </>
    ),
  },
  {
    name: "Biscuit",
    face: { x: 50, y: 50, s: 1.05 },
    body: (
      <>
        <circle cx={50} cy={54} r={36} fill="#E7B566" {...line} />
        <circle cx={50} cy={54} r={29} fill="none" stroke="#C48A3A" strokeWidth={2} strokeDasharray="3 5" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i / 8) * Math.PI * 2;
          return <circle key={i} cx={50 + 32.5 * Math.cos(a)} cy={54 + 32.5 * Math.sin(a)} r={1.8} fill="#A86F28" />;
        })}
      </>
    ),
  },
  {
    name: "Samosa",
    face: { x: 50, y: 64, s: 1 },
    body: (
      <>
        <path d="M50 12 Q55 12 58 18 L88 79 Q91 88 81 88 H19 Q9 88 12 79 L42 18 Q45 12 50 12 Z" fill="#EBA93C" {...line} />
        <path d="M24 82 l4 -5 M36 84 l3 -6 M64 84 l-3 -6 M76 82 l-4 -5" stroke="#B9761E" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M44 24 L30 52" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.55} />
      </>
    ),
  },
  {
    name: "Rusk",
    face: { x: 50, y: 58, s: 1 },
    body: (
      <>
        <path d="M16 40 Q16 24 32 24 H68 Q84 24 84 40 V76 Q84 88 72 88 H28 Q16 88 16 76 Z" fill="#B86A2E" {...line} />
        <path d="M22 42 Q22 31 33 31 H67 Q78 31 78 42 V75 Q78 82 71 82 H29 Q22 82 22 75 Z" fill="#E6A75E" />
        {[
          [30, 40],
          [70, 44],
          [28, 74],
          [72, 76],
          [40, 78],
        ].map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={1.6} fill="#B86A2E" />
        ))}
      </>
    ),
  },
  {
    name: "Jalebi",
    face: { x: 50, y: 52, s: 0.72 },
    body: (
      <>
        <path d={JALEBI} fill="none" stroke={INK} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
        <path d={JALEBI} fill="none" stroke="#F39A2B" strokeWidth={7.5} strokeLinecap="round" strokeLinejoin="round" />
        <path d={JALEBI} fill="none" stroke="#FFD07A" strokeWidth={2} strokeLinecap="round" strokeDasharray="4 9" />
        <circle cx={50} cy={54} r={15} fill="#F7B24A" stroke={INK} strokeWidth={2.4} />
      </>
    ),
  },
  {
    name: "Vada Pav",
    face: { x: 50, y: 38, s: 0.85 },
    body: (
      <>
        <path d="M18 64 H82 Q82 84 62 86 H38 Q18 84 18 64 Z" fill="#E8AE62" {...line} />
        <path d="M14 56 Q14 50 22 50 H78 Q86 50 86 56 Q86 64 78 64 H22 Q14 64 14 56 Z" fill="#A8692A" {...line} />
        <path d="M16 51 Q16 18 50 18 Q84 18 84 51 Z" fill="#E8AE62" {...line} />
        <path d="M19 54 q5 4 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0" fill="none" stroke="#5FA052" strokeWidth={3.4} strokeLinecap="round" />
        <path d="M30 26 l2 1 M66 25 l2 -1 M40 22 l2 0 M72 34 l2 1 M27 36 l1 2" stroke="#FFF3D6" strokeWidth={2.4} strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Steel Tumbler",
    face: { x: 50, y: 60, s: 1 },
    body: (
      <>
        <path d="M27 24 H73 L65 87 Q64 92 59 92 H41 Q36 92 35 87 Z" fill="#C8CED4" {...line} />
        <ellipse cx={50} cy={24} rx={23} ry={5} fill="#E4E8EC" {...line} />
        <path d="M34 32 L39 84" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.8} />
        <path d="M64 32 L61 84" stroke="#A3ABB3" strokeWidth={2.4} strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Sugar Bowl",
    face: { x: 50, y: 66, s: 0.95 },
    body: (
      <>
        <path d="M62 12 L72 42" stroke="#A3ABB3" strokeWidth={5} strokeLinecap="round" />
        <path d="M62 12 L72 42" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
        <path d="M24 48 Q24 26 50 26 Q76 26 76 48 Z" fill="#F7F1E6" {...line} />
        <circle cx={50} cy={24} r={4.5} fill="#6C9BD2" {...line} />
        <path d="M14 48 H86 Q84 88 50 88 Q16 88 14 48 Z" fill="#F7F1E6" {...line} />
        <path d="M17 56 H83" stroke="#6C9BD2" strokeWidth={5} />
        <path d="M14 48 H86 Q84 88 50 88 Q16 88 14 48 Z" fill="none" {...line} />
      </>
    ),
  },
  {
    name: "Elaichi",
    face: { x: 50, y: 56, s: 0.95 },
    body: (
      <>
        <path d="M50 10 q4 2 3 8" fill="none" stroke="#5E7F2F" strokeWidth={3.2} strokeLinecap="round" />
        <path d="M50 16 C82 22 84 82 50 92 C16 82 18 22 50 16 Z" fill="#9CC25F" {...line} />
        <path d="M50 18 C38 40 38 70 50 90 M50 18 C62 40 62 70 50 90" fill="none" stroke="#6E9A3A" strokeWidth={2} opacity={0.7} />
        <path d="M34 34 Q30 48 32 60" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.5} />
      </>
    ),
  },
];

export function Character({
  index,
  size = 48,
  mood = "happy",
  className = "",
  title,
  masked = false,
}: {
  index: number;
  size?: number;
  mood?: Mood;
  className?: string;
  title?: string;
  /** Draw a spy's domino mask over the eyes (animated off by .unmasking). */
  masked?: boolean;
}) {
  const c = CHARACTERS[((index % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length];
  return (
    <svg
      className={`character ${className}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={title ?? c.name}
    >
      <ellipse cx={50} cy={95} rx={26} ry={3.5} fill={INK} opacity={0.12} />
      {c.body}
      <Face {...c.face} mood={mood} />
      {masked && <SpyMask {...c.face} />}
    </svg>
  );
}
