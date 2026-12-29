// Short, soft sounds synthesised with Web Audio. No files, no background music.
// The AudioContext is created on the first tap (browsers require a user gesture).

import { useSyncExternalStore } from "react";

export type SoundName = "tap" | "join" | "submit" | "turn" | "vote" | "drumroll" | "reveal" | "win" | "lose";

const MUTE_KEY = "chaispy:muted";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = localStorage.getItem(MUTE_KEY) === "1";
const listeners = new Set<() => void>();

function audio(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
  }
  return ctx;
}

/**
 * Start (or restart) audio. Must run inside a user gesture. On touch screens only the finger-up
 * events (pointerup / touchend / click) count as a gesture, not pointerdown, so iPhones need these.
 * iOS also leaves the context "interrupted" after a screen lock or call, not just "suspended".
 */
function unlock(): void {
  const ac = audio();
  if (!ac || ac.state === "running") return;
  void ac.resume().catch(() => {});
  // Older iOS only fully unlocks once something has actually played inside the gesture.
  const src = ac.createBufferSource();
  src.buffer = ac.createBuffer(1, 1, 22050);
  src.connect(ac.destination);
  src.start(0);
}

/** Call once at startup: unlock audio on the first touch and add a soft tap to buttons. */
export function installSound(): void {
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse") unlock(); // a mouse press counts as a gesture; a touch press does not
    const el = (e.target as HTMLElement | null)?.closest("button");
    if (el && !(el as HTMLButtonElement).disabled && !el.classList.contains("no-tap")) play("tap");
  };
  window.addEventListener("pointerdown", onDown, { capture: true });
  for (const type of ["pointerup", "touchend", "click", "keydown"]) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
  // Coming back from a locked screen: try straight away; the next tap retries if Safari says no.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
  });
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  listeners.forEach((l) => l());
}

export function useMuted(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => muted,
  );
}

// ---------- building blocks ----------

function tone(
  freq: number,
  start: number,
  dur: number,
  opts: { type?: OscillatorType; gain?: number; slideTo?: number; attack?: number } = {},
): void {
  const ac = ctx!;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, start);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, start + dur);
  const peak = opts.gain ?? 0.6;
  const attack = opts.attack ?? 0.008;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(master!);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(start: number, dur: number, opts: { gain?: number; filter?: number; q?: number } = {}): void {
  const ac = ctx!;
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = opts.filter ?? 1200;
  f.Q.value = opts.q ?? 1;
  const g = ac.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.4, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(start, Math.random() * 0.3);
  src.stop(start + dur + 0.02);
}

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI note -> Hz

// ---------- the sounds ----------

const SOUNDS: Record<SoundName, (t: number) => void> = {
  // a soft wooden tick
  tap: (t) => tone(820, t, 0.05, { type: "triangle", gain: 0.18, slideTo: 620 }),
  // two-note welcome chime
  join: (t) => {
    tone(NOTE(76), t, 0.25, { type: "triangle", gain: 0.35 });
    tone(NOTE(81), t + 0.09, 0.35, { type: "triangle", gain: 0.35 });
  },
  // bubbly pop, like a sugar cube dropping in
  submit: (t) => {
    tone(520, t, 0.12, { gain: 0.5, slideTo: 1100 });
    tone(1400, t + 0.06, 0.06, { type: "triangle", gain: 0.15 });
  },
  // gentle bell: it's your turn
  turn: (t) => {
    tone(NOTE(84), t, 0.6, { gain: 0.32 });
    tone(NOTE(91), t, 0.45, { gain: 0.12 });
    tone(NOTE(84), t + 0.18, 0.6, { gain: 0.22 });
  },
  // paper slip + soft thud into the box
  vote: (t) => {
    noise(t, 0.12, { gain: 0.18, filter: 3000, q: 0.6 });
    tone(150, t + 0.12, 0.18, { gain: 0.55, slideTo: 80 });
  },
  // ~2s roll that swells, then a soft cymbal
  drumroll: (t) => {
    const hits = 26;
    for (let i = 0; i < hits; i++) {
      const at = t + i * 0.08;
      noise(at, 0.07, { gain: 0.06 + (i / hits) * 0.22, filter: 900, q: 0.8 });
      tone(180, at, 0.05, { gain: 0.05 + (i / hits) * 0.12, slideTo: 120 });
    }
    noise(t + hits * 0.08, 0.6, { gain: 0.25, filter: 6000, q: 0.4 });
  },
  // bright little arpeggio
  reveal: (t) => {
    [72, 76, 79, 84].forEach((n, i) => tone(NOTE(n), t + i * 0.07, 0.3, { type: "triangle", gain: 0.3 }));
  },
  win: (t) => {
    [72, 76, 79].forEach((n, i) => tone(NOTE(n), t + i * 0.1, 0.25, { type: "triangle", gain: 0.3 }));
    tone(NOTE(84), t + 0.3, 0.7, { type: "triangle", gain: 0.35 });
    tone(NOTE(88), t + 0.3, 0.7, { gain: 0.15 });
  },
  lose: (t) => {
    tone(NOTE(67), t, 0.3, { type: "triangle", gain: 0.3 });
    tone(NOTE(63), t + 0.22, 0.55, { type: "triangle", gain: 0.3, slideTo: NOTE(62) });
  },
};

export function play(name: SoundName): void {
  if (import.meta.env.DEV) ((window as unknown as { __sounds?: string[] }).__sounds ??= []).push(muted ? `${name}(muted)` : name);
  if (muted) return;
  const ac = audio();
  if (!ac || ac.state !== "running") return;
  SOUNDS[name](ac.currentTime + 0.01);
}
