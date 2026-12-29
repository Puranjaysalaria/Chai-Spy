# Chai Spy

A multiplayer impostor word game for office breaks, played in phone browsers. Everyone at the table
gets the secret word except one player, the impostor, who sees only the category and has to blend in.

- **Live:** https://chai-spy.chai-spy.workers.dev (open it on a phone, host a game, others scan the QR code)
- **Repo:** https://github.com/Puranjaysalaria/Chai-Spy
- **Character gallery:** https://chai-spy.chai-spy.workers.dev/cast (every character, mood and animation)

You need 4 players for a game. To try it alone, host in the browser and fill the other seats with bots:
`npm run bots -- --url https://chai-spy.chai-spy.workers.dev --join CODE --players 3`

---

## The choices I made, and why

### 1. The server owns the game; phones only display it

All game state lives in one **Durable Object per event**: roles, turn order, timers, votes and scores.
A phone sends intents ("I vote for Ravi") and draws whatever view it gets back. It never decides anything.

*Why:* in an impostor game, the secret is the game. If the word ever reached the impostor's phone,
even hidden in the page, anyone could find it with dev tools. One Durable Object per event also gives
a single place where every action is applied in order, so two players can't take the same chit or
vote twice.

### 2. The rules are a pure function, separate from the server

`shared/engine.ts` is plain TypeScript with no network or storage: `applyAction(state, action, now)`
and `tick(state, now)`. The Durable Object (`worker/room.ts`) is a thin shell around it that loads
state, applies the action, saves, sets one alarm and broadcasts.

*Why:* the rules can be tested without a server. 79 tests run in about a second and cover roles,
clue checks, voting and ties, every win rule, scoring, leaving and rejoining, late joiners and table splitting.
The random generator is seeded, so a failing test always replays the same way.

### 3. One function decides what each player may see

`shared/view.ts` turns the full state into a separate view for each player. The word goes only to
insiders, votes stay secret until the reveal, and the 6 guess choices go only to the impostor. Every
message to a phone passes through this one function.

*Why:* secrecy is enforced in one place that can be checked, not spread across the UI. The tests and
the bot script both check, on every message, that the impostor never received the word.

### 4. Timers are deadlines, not countdowns

Each phase stores an absolute end time. The Durable Object sets one alarm for the next deadline, and
`tick(now)` advances whatever has expired. Phones show a countdown from the same deadline, corrected
for their clock difference from the server.

*Why:* Durable Objects can sleep between messages, and phones lock their screens. A deadline survives
both, so a timer never stops because someone's phone went dark.

### 5. Reconnecting is normal, not an error

Each player gets a secret token, saved on their phone per event. Refresh the page or unlock the screen
and you rejoin with the same seat, role and score. The app reconnects by itself, with a
"reconnecting…" banner while it does.

| Situation | What happens |
|---|---|
| Away briefly | Your turn and vote time out as normal; you're still in the game |
| Away over 2 minutes | You leave the current game but keep your score |
| Host away 30s, or leaves | The host role passes to the next player |
| Impostor leaves | The insiders win that game |
| Joins mid-game | Watches without seeing the word; dealt into the next game |
| Same name as someone | Becomes "Asha 2" |
| Away under 30s when a game starts | Still dealt in (the 60-bot run caught this one) |

*Why:* on office Wi-Fi with locked phones, disconnects happen constantly. The game should shrug them off.

### 6. Stack and hosting

TypeScript throughout, React + Vite for the client, Cloudflare Workers with hibernatable WebSockets.
The Worker serves the app and the API on one URL, so there's no separate backend to host.
An event deletes its own data 24 hours after the last player leaves.

### 7. Design: one action per screen

Cream paper background, dark ink outlines and one orange accent. Each screen has one obvious button,
sized for a thumb and readable at 360px wide.

- 10 original SVG characters drawn in code (`src/characters.tsx`): Cutting Chai, Kettle, Biscuit,
  Samosa, Rusk, Jalebi, Vada Pav, Steel Tumbler, Sugar Bowl and Elaichi. They share one face with
  7 moods: happy while waiting, thinking on your turn, sleepy when away, sad when voted out, caught when
  unmasked, smug for a winning impostor.
- **Hold to peek:** the word shows only while your thumb is down, so neighbours can't read it over
  your shoulder.
- **Animations:** chits flip like paper, votes drop into a ballot box, and the reveal plays a drumroll
  before a stamp lands and the impostor's mask flies off. Phones set to reduce motion get no animations.
- **Sound:** short, soft sounds synthesised with Web Audio, with no audio files and no music. The mute
  button is on every screen and is remembered.

### 8. Rules I decided where the brief didn't say

| Question | My choice | Reason |
|---|---|---|
| What happens after a tied vote? | A new clue round with the same players | A tie removes nobody, so more clues give the table something new to judge |
| Do voted-out insiders score when the insiders win? | Yes, 2 points | They played for the team; otherwise there's no reason to bet carefully |
| What do watchers see? | Category only, never the word | A watcher could shout it out or show it to the impostor |
| How long is the tournament final? | One game | Keeps the event to a coffee break; 3 table games plus the final take roughly 20 minutes with people |
| When does discussion end? | When every alive player taps "Ready to vote", or the timer runs out. The host can force it at their own table. | With several tables at once, one host can't watch them all |
| Gap between tournament games | 20 seconds, or sooner if everyone taps Ready | Time to read the result without stalling the table |
| A qualifier leaves before the final | The next-best player at that table takes the place | The final should always have enough players |
| What do correct predictions earn? | A crowd point, kept separate, plus a "Crystal Ball" award | Watchers have something to play for without changing the finalists' ranking |
| How many awards per player? | One each | In testing, one player won 4 of 5 awards. Spreading them gets more people on the podium. |
| Can two players give the same clue? | No. A repeat is rejected ("Someone already said that!"), ignoring capitals, spaces and plurals, across all rounds. | Typed clues stay on screen, so copying one is a free, safe move for an impostor who doesn't know the word |
| How strict is the "don't say the word" check? | Whole words, not raw text: "chair" is fine when the word is Chai, but "pine apple", "p-i-n-e-a-p-p-l-e" and "mangoes" are caught | The first version did a plain text search, which rejected honest clues and let spaced-out cheats through |
| Two-word secret words | The main parts count as the word: "station" is blocked for Railway station, "cooker" for Pressure cooker. Short parts like "hot" or "pin" are allowed. | Saying half of a two-word word gives it away |
| Can settings change mid-game? | No, only between games (checked on the server, not just hidden in the UI) | Switching from typed to spoken clues halfway through would break the round |

**Rules I considered and kept as they are**

- **The impostor is picked at random every game,** even if the same person was impostor last time.
  Ruling out last game's impostor would tell everyone who it *isn't*.
- **A vote nobody casts counts as a tie.** If everyone lets the timer run out twice, the impostor wins,
  which rewards the impostor for a table that isn't paying attention.
- **The most votes wins, even if some players didn't vote.** Waiting for every vote would let one
  absent player stall the table.
- **Typed names and clues aren't filtered for bad language.** A word filter is easy to get around and
  catches innocent words; this is a game among colleagues. It's listed under next steps.

### 9. Tournament (9+ players)

- Players are shuffled into ceil(n/8) tables, with sizes differing by at most one (60 players → 8 tables
  of 7–8). Tables play 3 games each, at the same time.
- The top 2 per table reach the final (top 1 if more than 4 tables), at most 8 finalists. Ties are broken
  by a random draw made at the start; the finalists screen marks who got in by draw.
- Everyone else watches the final and predicts the impostor once. The podium follows on its own.

### 10. How I checked it

- **79 rule tests** (`npm test`), including table splitting for every count from 9 to 200 players and
  full simulated tournaments of 9, 20, 33 and 60 players.
- **Bot script** (`scripts/bots.ts`): real WebSocket clients that play whole games and check, on every
  message, that there is exactly one impostor, that the impostor never received the word, and that
  every phone shows the same scores. With `--chaos`, bots randomly drop and reconnect.
- **60-bot tournament on the live site:** 8 tables, 25 games, over 1,000 random reconnects, every check
  passed in about 4 minutes.
- **By hand on the live site**, at phone size with three browser sessions: hosting, settings, joining by
  code and QR link, duplicate names, the full game flow, refresh mid-game, a late joiner, the host
  leaving, mute and the podium.

### 11. What I'd do next

- Spoken-clue mode relies on the table talking out loud; the app only tracks whose turn it is. It could
  use the phone's speech recognition to show what was said.
- A host dashboard for big events: kick a player, pause, or move someone between tables.
- More word packs, chosen by the host in the lobby.
- An optional bad-language filter for names and clues, and a host button to remove a player.

---

## Run it locally

```sh
npm install
npm run dev          # app + Worker + Durable Object on http://localhost:5173
npm test             # rule tests
npm run typecheck
npx wrangler login   # once
npm run deploy       # build and publish to Cloudflare
```

Bots:

```sh
npm run bots -- --players 6 --games 3          # bots host and play 3 games
npm run bots -- --players 8 --chaos 0.03       # bots randomly drop and reconnect
npm run bots -- --players 60 --chaos 0.005     # full 60-player tournament
npm run bots -- --join ABCDE --players 4       # fill seats in a game you host in the browser
```

Add `--url https://chai-spy.chai-spy.workers.dev` to run any of these against the live site.

## Editing words

All 60 words live in [`shared/words.ts`](shared/words.ts): 10 categories of 6, all office-safe.
Each category needs at least 6 words, because the impostor's guess shows the word plus 5 others from
the same category. `npm test` checks this.

## Where things are

```
shared/   engine.ts      game rules: applyAction / tick / nextDeadline (no I/O)
          tournament.ts  table splitting, qualifying, final, predictions, standings
          view.ts        what each player is allowed to see
          words.ts       the word list    titles.ts  podium awards
worker/   index.ts       HTTP routes       room.ts    the Durable Object (one per event)
src/      React client: RoomScreen (lobby, podium), GameScreens, TournamentScreens,
          characters.tsx, sound.ts, index.css (design system)
tests/    rule tests       scripts/   bot client and load script
```

## Game rules

1. The host creates a game and also plays. Others join by QR code or 5-letter room code, then pick a
   name and 1 of 10 characters.
2. Host settings: clue timer (30s), discussion timer (60s), spoken or typed clues.
3. Each player picks a face-down chit. Insiders see the word; the impostor sees only the category.
4. One clue each, in turn. Random starter, never the impostor. Typed clues stay on screen.
5. Discussion, then a secret vote. A tie removes nobody.
6. A caught impostor gets one guess from 6 words to steal the win.
7. The impostor wins on a correct guess, when 2 players remain, or after two tied votes in a row.
8. Voted-out players bet once on who the impostor is.

**Points:** each insider 2 for a win, impostor 4 for a win, correct bet 1.
