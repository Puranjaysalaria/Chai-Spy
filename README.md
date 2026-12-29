# Chai Spy

A multiplayer impostor word game for office chai breaks, played on phones in the browser.
Everyone at the table gets the secret word except one player, the impostor, who only knows the
category and has to blend in.

- **Live:** https://chai-spy.chai-spy.workers.dev (host on one phone; others scan the QR code)
- **Repo:** https://github.com/Puranjaysalaria/Chai-Spy

A game needs 4 players. To try it alone, host in the browser and fill the seats with bots:
`npm run bots -- --url https://chai-spy.chai-spy.workers.dev --join CODE --players 3`

## How it plays

1. Pick a face-down chit, then **hold to peek** at your role (it hides when you let go).
2. One clue each, in turn. The impostor never goes first.
3. Discuss, then a secret vote. A caught impostor gets one guess from 6 words to steal the win.
4. Voted-out players bet on the impostor. Points: insiders 2 each, impostor 4, correct bet 1.

**4–8 players** play at one table. **9 or more** turns it into a **tournament**: balanced tables play
3 games each at the same time, the top players meet in a final, and everyone else watches and
predicts the impostor. Then a podium with awards like *Master of Disguise*.

## The choices I made, and why

- **The server owns the game.** Roles, turns, timers, votes and scores live in one Cloudflare Durable
  Object per event; phones only send actions and draw what they're sent. *Why:* the secret is the
  game. The impostor's phone is never sent the word, so it can't be found with dev tools.
- **One function decides what each player sees** (`shared/view.ts`). The word goes only to insiders,
  votes stay secret until the reveal, and guess options go only to the impostor.
- **The rules are pure code, separate from the server** (`shared/engine.ts`), so they're tested
  without a network: 79 tests run in about a second.
- **Timers are deadlines, not countdowns.** A deadline survives locked phones and a sleeping server.
- **Disconnects are normal.** A token saved on the phone means refreshing or unlocking puts you back
  in your seat with the same role and score. If the host leaves, the host role passes on. If the
  impostor leaves, the insiders win. Late joiners watch until the next game.
- **Phone first, one action per screen.** Big thumb-sized buttons, readable at 360px. 10 original
  chai-time characters drawn in code, paper chits, a ballot box, a drumroll reveal, and soft sounds
  made in the browser (no audio files, no music, with a mute button).
- **One URL, nothing else to run:** Cloudflare Workers serve the app, the API and the WebSockets.

## Rules I decided where the brief was open

| Question | Choice | Why |
|---|---|---|
| Tied vote | Nobody leaves; a new clue round. Two ties in a row and the impostor wins. | Gives the table more to judge, without stalling forever |
| Same clue twice | Refused ("Someone already said that!"), ignoring capitals and plurals | Copying a clue on screen is a free pass for the impostor |
| Saying the word | Checked by whole word: "chair" is fine for Chai, "pine apple" is caught for Pineapple | A plain text search blocked honest clues and missed cheats |
| Discussion | Ends when everyone taps *Ready to vote*, or the timer runs out | With several tables at once, one host can't run them all |
| Watchers | See the category, never the word | They could give it away |
| Tournament final | One game; watchers win a crowd point for a correct prediction | Fits a break; gives the crowd something to play for |
| Impostor choice | Random every game, even the same person twice | Ruling out the last impostor would give a clue |

## How I tested it

- **79 rule tests** (`npm test`): roles, clue checks, voting, every win rule, scoring, leaving and
  rejoining, and table splitting for every size from 9 to 200 players.
- **Bot script** (`scripts/bots.ts`): bots play full games over real connections and check that there's
  one impostor, that the impostor never gets the word, and that every phone shows the same scores.
  A **60-player tournament on the live site** passed with over 1,000 random disconnects.
- **On real screens:** full games in the browser at phone size, and on an iPhone.

## What I'd do next

Speech-to-text for spoken clues, more word packs to choose from, and host tools for big events
(remove or move a player, pause the game).

## Run it

```sh
npm install
npm run dev       # http://localhost:5173
npm test
npm run deploy    # after `npx wrangler login`
```

Words live in [`shared/words.ts`](shared/words.ts): 10 categories of 6, easy to edit.
Code: `shared/` holds the rules (engine, tournament, views), `worker/` the server, `src/` the React app.
