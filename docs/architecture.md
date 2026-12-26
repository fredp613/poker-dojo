# Architecture

```
src/core/      Rules and AI. Pure TypeScript: no DOM, no storage, no Date, seeded randomness.
  engine.ts      One JSON state object. startHand() and act() change it and return events.
  eval.ts        Hand scoring. Higher always wins, even in lowball.
  variants.ts    The ten games as data.
  ai/            ranges (hand reading), solver (CFR+), bot (levels), analysis (odds, grading), draws
  casino/        Blackjack, roulette, craps, baccarat: rules, odds, advice, questions, regulars
  family/        500, Crazy Eights, Last Card, War, Solitaire: rules and opponents
src/i18n/      French: the dictionary, the translator, and the watcher that applies it
src/db/        Drizzle schema, generated migrations, Store (every query)
src/auth/      WebCrypto only: root key, invitations, password hashing, passkey checks
src/table/     Show (moves things), the Three.js stage that draws them, views and designs (looks.ts), players (people.ts)
src/ui/        Screens, in plain DOM
src/app/       Backends, session logic, statistics
src/worker/    Runs the AI off the main thread
server/        Express, Passport, sessions
```

## Decisions

**Events drive animation.** `act()` finishes the rules instantly and returns what happened. `Show` replays the events. The game can never be left half-way by a dropped frame, and every view shares one choreography.

**Replays are re-played, not recorded.** A hand is saved as the table before the deal, the shuffle state and the list of actions (`src/core/replay.ts`). Running the engine again rebuilds any step. If a rule in the engine changes, older replays may come out differently, so keep `startHand()` and `act()` stable or drop old replays. The newest 400 are kept.

**A stage is small.** A new camera view or table design is one entry in `src/table/looks.ts`. A new player needs a look in `src/table/people.ts` as well as a portrait.

**Views, not trust.** AI code takes the result of `viewFor(game, seat)`. Do not pass a raw `GameState` to anything in `ai/`.

**Two backends, one Store.** Both SQLite drivers are synchronous in Drizzle, so the same class runs in both places.

**CDN with fixed hashes.** Production loads Three.js, sql.js and fonts from jsDelivr. `vite.config.ts` pins the installed version and adds a SHA-384 hash of the file in `node_modules`, so an altered file is refused. `drizzle-orm` and the WebAuthn helper are small and are bundled.

**The table adapts to the device.** With people on screen it draws continuously, so it watches how late each frame arrives. A device that falls behind first loses shadows and some sharpness, then people move only when they act. Drawing never takes more than about half the time, so buttons stay quick.

**Feelings are data, not magic.** `src/core/mind.ts` is pure and seeded. `Character` (personality, experience, record) lasts between games in the `characters` table; `Mind` (meters, mood) lives in the saved game. Bots receive only a `Tone` of three capped numbers, so a mood can never carry hidden cards. `outcome()` reads finished hands and nothing a player at the table could not have seen.

**A real table is the same engine, waiting to be told.** With `manual` set, `GameState` deals unknown cards (-1) and stops in two extra phases: `cards`, until `dealBoard` says what came, and `show`, until `settle` says who had what or who won. Everything entered is a `Step` in the hand's `Replay`, so taking something back is playing the hand again without its last step. `src/ui/real-table.ts` extends `TableScreen` and only replaces the parts that ask bots or the shuffler. Money is kept in cents (`cents`), and the coach's bets are rounded to the small blind (`grain`). The practice game and the real one are stored side by side in the one saved-game row.

**The house always wins, so the rating ignores money.** In the casino games, a rating follows `HouseMark`s: how good each bet and play was, and the dealer's questions. The numbers are worked out, not typed in: baccarat counts every deal, craps every roll, blackjack every card still unseen. `tests/unit/casino.test.ts` checks them against published figures. Every game goes through `src/core/casino/play.ts`, so the screen does not need to know its rules.

**Casino advice never sees hidden cards.** `advice.ts` works from `visible(g)`, which leaves out the dealer's hole card and the order of the shoe. A test swaps the hole card and expects the same advice.

**A theme is a set of colours.** `src/ui/themes.ts` fills the variables at the top of `styles.css`. What players do (`--raise`, `--call`, `--allin`) keeps the same colours in every theme and only changes in colour-blind mode.

**Decks are drawn once.** `npm run art` renders each into one sheet. A new deck is an entry in `src/table/atlas.ts` and a face function in `scripts/`. Real players, teams and leagues are off limits: invent them.

**Family games share one table.** `src/ui/family/base.ts` runs turns, saving, undo and hints. Each game only describes its cards, places to tap and buttons, and `cards3d.ts` moves cards to match. Saves sit in the same table as the casino games.

**French is applied to the page, not to every call.** A `MutationObserver` translates text as it appears, from a dictionary keyed by the English. That keeps the code readable and lets a language switch happen at once, with the English kept beside each piece of text. The cost is that sentences built from parts need patterns, so tests list anything without a translation. The dictionary loads only when French is chosen.

## Threat notes

| Item | Pages | Express |
| --- | --- | --- |
| Break-glass key guessing | About 148 bits, PBKDF2 600,000 rounds, offline guessing is not practical | Same, plus rate limiting |
| Invitation forgery | ECDSA P-256 signature | Same |
| Invitation reuse | Blocked per device | Blocked in the database |
| Admin's signing key | Its own key per admin, certified by the inviter, stored encrypted with the admin's password. Link and code together make an admin, so send them separately | Same, and the server checks the role on every request |
| Cancelling an admin | Add their invitation ID to `revoked.json`: their role and everything they issued stop working | Cancel in the Invite tab |
| Skipping sign-in | Possible with developer tools; exposes only an empty game | Not possible |
| Reading saved data | Anyone with the unlocked device | Session cookie: HttpOnly, SameSite=Strict, new ID at sign-in |
| Cross-site requests | Not applicable | SameSite plus a required header |

The Express version trusts ratings sent by the player's own browser. That is fine for practice, but add server-side scoring before running any leaderboard.

A `github.io` address is shared by all of an account's Pages projects, so passkeys and browser storage are shared between them too. A custom domain separates them.
