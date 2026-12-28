# Chai Spy

A multiplayer impostor word game for office breaks, played in phone browsers.
Everyone gets the secret word except one player, the impostor, who sees only the category.

Live: https://chai-spy.chai-spy.workers.dev

## Run it

```sh
npm install
npm run dev          # Vite + the Worker and Durable Object in workerd, on http://localhost:5173
npm test             # engine tests (Vitest)
npm run typecheck
```

Phones on the same Wi-Fi can open the "Network" URL Vite prints.

```sh
npx wrangler login   # once
npm run deploy       # build + wrangler deploy
```

### Bots

```sh
npm run bots -- --players 6 --games 3              # bots host and play 3 games, checking invariants
npm run bots -- --players 8 --chaos 0.03           # bots randomly drop and resume their sockets
npm run bots -- --players 60 --chaos 0.005         # full 60-player tournament
npm run bots -- --players 6 --spoken               # spoken-clue mode
npm run bots -- --join ABCDE --players 4           # fill seats in a game you host in the browser
npm run bots -- --url https://your-worker.workers.dev --players 6
```

## How a game works

1. The host creates a game (and plays). Others scan the QR code or enter the 5-letter code.
2. Each player picks a face-down chit; one hides the impostor role.
3. Hold to peek: insiders see the word, the impostor sees only the category.
4. Clues one at a time (random starter, never the impostor), then discussion, then a secret vote.
5. A tie removes nobody. An unmasked impostor gets one guess from 6 words to steal the win.
6. The impostor also wins when only 2 players remain, or after two tied votes in a row.
7. Voted-out players bet once on the impostor.

**Points:** insiders 2 each for a win (including voted-out insiders), impostor 4 for a win, correct bet 1.

### Tournament (9+ players)

- Players are shuffled into ceil(n/8) tables of 4–8, with sizes differing by at most one. Tables play 3 games
  each, in parallel. A table's next game starts 20s after the last, or as soon as everyone taps ready.
- The top 2 per table by table points reach the final (top 1 with more than 4 tables), at most 8 finalists.
  Ties are broken by a hidden random draw made at the start, and the finalists screen flags them.
- The final is one game. Everyone else watches and predicts the impostor once, for a crowd point.
- Standings put the finalists first (final points, then table points), then everyone else.
  The podium follows by itself.

### Design and sound

10 original SVG characters (`src/characters.tsx`) with 7 moods. The cartoon design system is in
`src/index.css`. Sounds are synthesised with Web Audio in `src/sound.ts`, with no audio files.
Open `/cast` to see every character, mood and animated piece.

## Editing words

All words live in [`shared/words.ts`](shared/words.ts). Each category needs at least 6 words,
because the impostor's guess shows the word plus 5 others from the same category.
`npm test` checks this.

## Architecture

```
shared/   engine.ts   pure reducer: applyAction / tick(now) / nextDeadline, no I/O
          tournament.ts table splitting, qualifying, final, predictions
          view.ts     per-player projection: the only path state takes to a client
          protocol.ts socket messages; types.ts server state; words.ts; titles.ts
worker/   index.ts    HTTP routes: POST /api/events, GET /api/events/:code, /ws/:code
          room.ts     EventRoom Durable Object (one per event)
src/      React client (App, RoomScreen, GameScreens, net.ts socket hook)
tests/    rule tests     scripts/  bot client + load script
```

- **The server owns everything.** Roles, timers, votes and scores live in the Durable Object.
  Clients send intents and render the view they receive.
- **Secrets.** The word goes only to insiders, votes are never broadcast, and the guess options
  go only to the impostor. The tests and the bot script both check this.
- **Timers** are absolute deadlines in state. One Durable Object alarm is set to the next deadline,
  and `tick(now)` advances anything that has expired.
- **Rejoin.** Each player has a secret token in localStorage, per event. Refreshing, or coming back
  from a locked screen, reconnects with the same seat, role and score.
- **Disconnects.** A disconnected player's turn and vote time out normally. After 2 minutes away they
  leave the current game (scores are kept). The host role moves on after 30 seconds away.
  If the impostor leaves, the insiders win.
- **Late joiners** watch the current game and are dealt into the next one (in a tournament they watch).
- **Brief absences** (under 30s) still count as present when a game is seated.
- **Idle events** delete their own storage 24 hours after everyone has gone.
