# Architecture

```
src/core/      Rules and AI. Pure TypeScript: no DOM, no storage, no Date, seeded randomness.
  engine.ts      One JSON state object. startHand() and act() change it and return events.
  eval.ts        Hand scoring. Higher always wins, even in lowball.
  variants.ts    The ten games as data.
  ai/            ranges (hand reading), solver (CFR+), bot (levels), analysis (odds, grading), draws
src/db/        Drizzle schema, generated migrations, Store (every query)
src/auth/      WebCrypto only: root key, invitations, password hashing, passkey checks
src/table/     Show (moves things) and two Stages (2D PixiJS, 3D Three.js) that draw them
src/ui/        Screens, in plain DOM
src/app/       Backends, session logic, statistics
src/worker/    Runs the AI off the main thread
server/        Express, Passport, sessions
```

## Decisions

**Events drive animation.** `act()` finishes the rules instantly and returns what happened. `Show` replays the events. The game can never be left half-way by a dropped frame, and both tables share one choreography.

**Replays are re-played, not recorded.** A hand is saved as the table before the deal, the shuffle state and the list of actions (`src/core/replay.ts`). Running the engine again rebuilds any step. If a rule in the engine changes, older replays may come out differently, so keep `startHand()` and `act()` stable or drop old replays. The newest 400 are kept.

**A stage is small.** To add a third look, implement `Stage` in `src/table/pose.ts`: place a card, a chip stack and a button, and say where seats are.

**Views, not trust.** AI code takes the result of `viewFor(game, seat)`. Do not pass a raw `GameState` to anything in `ai/`.

**Two backends, one Store.** Both SQLite drivers are synchronous in Drizzle, so the same class runs in both places.

**CDN with fixed hashes.** Production loads PixiJS, Three.js, sql.js and fonts from jsDelivr. `vite.config.ts` pins the installed version and adds a SHA-384 hash of the file in `node_modules`, so an altered file is refused. `drizzle-orm` and the WebAuthn helper are small and are bundled.

## Threat notes

| Item | Pages | Express |
| --- | --- | --- |
| Break-glass key guessing | About 148 bits, PBKDF2 600,000 rounds, offline guessing is not practical | Same, plus rate limiting |
| Invitation forgery | ECDSA P-256 signature | Same |
| Invitation reuse | Blocked per device | Blocked in the database |
| Skipping sign-in | Possible with developer tools; exposes only an empty game | Not possible |
| Reading saved data | Anyone with the unlocked device | Session cookie: HttpOnly, SameSite=Strict, new ID at sign-in |
| Cross-site requests | Not applicable | SameSite plus a required header |

The Express version trusts ratings sent by the player's own browser. That is fine for practice, but add server-side scoring before running any leaderboard.

A `github.io` address is shared by all of an account's Pages projects, so passkeys and browser storage are shared between them too. A custom domain separates them.
