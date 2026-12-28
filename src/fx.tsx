// Small animated pieces: paper chits, the ballot box, the drum, the mask, stamps, confetti.
import { useEffect, useRef, useState } from "react";
import { Avatar } from "./avatars";

const INK = "#2B2118";

/** Deterministic little tilt so chits look hand-dealt. */
const tilt = (i: number) => ((i * 37) % 11) - 5;

export function PaperChit(props: {
  index: number;
  taken: boolean;
  mine: boolean;
  disabled: boolean;
  avatar: number;
  onPick: () => void;
}) {
  const { index, taken, mine, disabled, avatar, onPick } = props;
  return (
    <button
      className={`chit ${taken ? "taken" : ""} ${mine ? "mine" : ""}`}
      style={{ "--r": `${tilt(index)}deg`, "--d": `${index * 70}ms` } as React.CSSProperties}
      disabled={disabled}
      onClick={onPick}
      aria-label={mine ? "Your chit" : taken ? "Taken" : `Chit ${index + 1}`}
    >
      <span className="chit-inner">
        <span className="chit-face chit-front">
          <svg viewBox="0 0 60 80" aria-hidden>
            <path d="M14 30 q16 -14 32 0 M14 44 q16 -14 32 0 M14 58 q16 -14 32 0" fill="none" stroke="#E7C9A0" strokeWidth={3} strokeLinecap="round" />
            <text x={30} y={50} textAnchor="middle" fontSize={26} fontWeight={700} fill={INK} opacity={0.75}>
              ?
            </text>
          </svg>
        </span>
        <span className="chit-face chit-back">
          <Avatar index={avatar} size={44} mood="excited" />
          <b>Yours</b>
        </span>
      </span>
    </button>
  );
}

/** Ballot box; a slip drops in every time the vote count goes up. */
export function BallotBox({ count, total }: { count: number; total: number }) {
  const prev = useRef(count);
  const [drops, setDrops] = useState<number[]>([]);
  useEffect(() => {
    if (count > prev.current) {
      const id = Date.now();
      setDrops((d) => [...d, id]);
      const t = setTimeout(() => setDrops((d) => d.filter((x) => x !== id)), 900);
      prev.current = count;
      return () => clearTimeout(t);
    }
    prev.current = count;
  }, [count]);

  return (
    <div className="ballot" aria-label={`${count} of ${total} votes in`}>
      <div className="ballot-slips">
        {drops.map((id) => (
          <span key={id} className="slip" />
        ))}
      </div>
      <svg className={`ballot-box ${drops.length ? "thud" : ""}`} viewBox="0 0 120 100" aria-hidden>
        <path d="M14 34 L60 18 L106 34 L60 50 Z" fill="#F9D9B0" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <path d="M44 33 L60 27.5 L76 33 L60 38.5 Z" fill={INK} />
        <path d="M14 34 V78 L60 94 V50 Z" fill="#F08A24" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <path d="M106 34 V78 L60 94 V50 Z" fill="#D27318" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <text x={37} y={74} textAnchor="middle" fontSize={20} fontWeight={700} fill="#fff" transform="skewY(18) translate(0 -12)">
          {count}
        </text>
      </svg>
      <span className="ballot-count">
        {count} / {total} votes in
      </span>
    </div>
  );
}

export function Drum() {
  return (
    <svg className="drum" viewBox="0 0 120 110" aria-hidden>
      <g className="stick stick-l">
        <path d="M30 8 L52 44" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <circle cx={30} cy={8} r={6} fill="#F9D9B0" stroke={INK} strokeWidth={3} />
      </g>
      <g className="stick stick-r">
        <path d="M90 8 L68 44" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <circle cx={90} cy={8} r={6} fill="#F9D9B0" stroke={INK} strokeWidth={3} />
      </g>
      <path d="M18 54 V88 Q60 104 102 88 V54" fill="#F08A24" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <path d="M18 60 L40 92 L60 62 L80 94 L102 60" fill="none" stroke="#FFF3E0" strokeWidth={3} strokeLinejoin="round" />
      <ellipse cx={60} cy={54} rx={42} ry={12} fill="#FFF8EC" stroke={INK} strokeWidth={4} />
    </svg>
  );
}

export function Stamp({ children, tone = "accent" }: { children: React.ReactNode; tone?: "accent" | "danger" | "ink" }) {
  return <span className={`stamp ${tone}`}>{children}</span>;
}

const CONFETTI_COLORS = ["#F08A24", "#F6C76B", "#2B2118", "#9CC25F", "#D9614C", "#6C9BD2"];

export function Confetti({ pieces = 36 }: { pieces?: number }) {
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: pieces }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 53) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              "--delay": `${(i % 12) * 90}ms`,
              "--dur": `${1800 + ((i * 131) % 1400)}ms`,
              "--spin": `${(i % 2 ? 1 : -1) * (360 + ((i * 47) % 360))}deg`,
              "--drift": `${((i * 29) % 80) - 40}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
