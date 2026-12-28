// Bot load / correctness script.
//
//   npm run bots -- --url http://localhost:5173 --players 6 --games 3
//   npm run bots -- --players 60 --chaos 0.01      (tournament, M4)
//
// Bots play full games over real WebSockets and check invariants as they go:
//  - exactly one impostor per game, and the impostor never receives the word
//  - every bot sees the same scores at the end
//  - refreshes (--chaos) keep the same role and score

import { Bot, createEvent } from "./bot";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const base = arg("url", "http://localhost:5173").replace(/\/$/, "");
const players = Number(arg("players", "6"));
const games = Number(arg("games", "3"));
const chaos = Number(arg("chaos", "0"));
const spoken = process.argv.includes("--spoken");
const timeoutMs = Number(arg("timeout", "600")) * 1000;

const failures: string[] = [];
const fail = (msg: string) => {
  if (failures.length < 50) failures.push(msg);
};

/** --join CODE: fill seats in a human-hosted game and play along until killed. */
async function joinOnly(code: string) {
  const bots = Array.from(
    { length: players },
    (_, i) => new Bot({ base, code, name: `Bot ${i + 1}`, avatar: (i + 1) % 10, delay: [600, 2500], chaos }),
  );
  for (const b of bots) await b.connect();
  console.log(`${players} bots joined ${code}; playing until you stop this script`);
}

async function main() {
  const joinCode = arg("join", "");
  if (joinCode) return joinOnly(joinCode.toUpperCase());
  const t0 = Date.now();
  const code = await createEvent(base);
  console.log(`event ${code} at ${base} — ${players} bots, ${games} game(s), chaos ${chaos}`);

  const bots: Bot[] = [];
  for (let i = 0; i < players; i++) {
    bots.push(new Bot({ base, code, name: `Bot ${i + 1}`, avatar: i % 10, chaos: i === 0 ? 0 : chaos }));
  }
  const host = bots[0];
  await host.connect();
  await waitFor(() => !!host.playerId, 5000, "host join");
  await Promise.all(bots.slice(1).map((b) => b.connect()));
  await waitFor(() => bots.every((b) => b.playerId) && (host.view?.players.length ?? 0) === players, 15000, "all join");
  console.log(`all ${players} joined in ${Date.now() - t0}ms`);

  host.command({ type: "setSettings", settings: { clueSeconds: 10, discussSeconds: 15, clueMode: spoken ? "spoken" : "typed" } });

  // Invariant checks on every view any bot receives.
  const roleSeen = new Map<string, Map<string, string>>(); // gameId -> playerId -> role
  const words = new Map<string, string>(); // gameId -> word (learned from insiders)
  for (const b of bots) {
    b.onView = (bot) => {
      const g = bot.view?.game;
      if (!g || !bot.playerId || bot.view!.watching) return;
      if (g.myRole) {
        const m = roleSeen.get(g.id) ?? new Map();
        const prev = m.get(bot.playerId);
        if (prev && prev !== g.myRole) fail(`${bot.opts.name} changed role in ${g.id}: ${prev} -> ${g.myRole}`);
        m.set(bot.playerId, g.myRole);
        roleSeen.set(g.id, m);
      }
      if (g.myRole === "insider" && g.word) words.set(g.id, g.word);
      if (g.myRole === "impostor" && g.phase !== "over") {
        if (g.word) fail(`impostor ${bot.opts.name} got the word field in ${g.id}`);
        const w = words.get(g.id);
        // The 6 guess options legitimately include the word; check everything else.
        const visible = JSON.stringify({ ...bot.view, game: { ...g, guessOptions: [] } });
        if (w && visible.toLowerCase().includes(w.toLowerCase()))
          fail(`impostor ${bot.opts.name} saw "${w}" in ${g.id} (${g.phase})`);
      }
    };
  }

  let played = 0;
  let lastGame = "";
  host.command({ type: "start" });
  await waitFor(
    () => {
      const v = host.view;
      const g = v?.game;
      if (!g || g.phase !== "over" || g.id === lastGame) return false;
      lastGame = g.id;
      played += 1;
      const imp = v!.players.find((p) => p.id === g.impostorId)?.name;
      console.log(`  ${g.id}: word "${g.word}", impostor ${imp}, ${g.winner ?? "-"} (${g.endReason}), rounds ${g.round}`);
      if (played < games) setTimeout(() => host.command({ type: "start" }), 300);
      return played >= games;
    },
    timeoutMs,
    "games to finish",
  );

  for (const [gameId, roles] of roleSeen) {
    const impostors = [...roles.values()].filter((r) => r === "impostor").length;
    if (impostors > 1) fail(`${gameId}: ${impostors} bots saw themselves as impostor`);
  }

  await new Promise((r) => setTimeout(r, 500));
  const scoreKey = (b: Bot) =>
    JSON.stringify(b.view?.players.map((p) => [p.id, p.score]).sort());
  const ref = scoreKey(host);
  for (const b of bots) if (scoreKey(b) !== ref) fail(`${b.opts.name} sees different scores`);

  const top = [...(host.view?.players ?? [])].sort((a, b) => b.score - a.score).slice(0, 5);
  console.log(`scores: ${top.map((p) => `${p.name} ${p.score}`).join(", ")}`);
  const errs = new Map<string, number>();
  for (const b of bots) for (const e of b.errors) errs.set(e, (errs.get(e) ?? 0) + 1);
  console.log(`reconnects: ${bots.reduce((n, b) => n + b.reconnects, 0)}, rejected actions: ${[...errs].map(([e, n]) => `${e} x${n}`).join("; ") || "none"}`);
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  bots.forEach((b) => b.close());
  if (failures.length) {
    console.error(`\nFAILED (${failures.length}):\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  console.log("OK — all invariants held");
  process.exit(0);
}

function waitFor(cond: () => boolean, ms: number, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const iv = setInterval(() => {
      if (cond()) {
        clearInterval(iv);
        resolve();
      } else if (Date.now() - started > ms) {
        clearInterval(iv);
        reject(new Error(`timed out waiting for ${what}`));
      }
    }, 50);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
