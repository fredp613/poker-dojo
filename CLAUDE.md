# Poker Dojo

Practice app for poker, four casino games and five family card games, in English and French. Read `README.md` for features and `docs/architecture.md` for structure.

## Commands

- `npm run typecheck`, `npm test`, `npm run test:e2e`. The full suite also runs on GitHub for `main` and pull requests into it.
- `npm run test:sanity` is the short pre-deploy check. Keep it under a minute.
- `main` does not deploy. When its full tests pass, a workflow opens a pull request into `production`; the owner's approval merges and publishes it. Never push to `production`, and never approve or merge that pull request for them.
- `npx vitest run tests/unit/engine.test.ts` for one file.
- Install with `npm install --legacy-peer-deps` (drizzle-orm lists optional peers that conflict).

## Rules that keep this working

- `src/core` stays pure: no DOM, storage, `Date` or `Math.random`. Randomness comes in as an `Rng`.
- AI, odds and hints only ever see `viewFor(state, seat)`. Never pass them a raw `GameState`.
- `GameState` is saved as JSON. If its shape changes, bump `v` and handle old saves in `readSave`.
- A real table (`manual`) never deals, guesses or shuffles a card. Unknown cards are -1, so check before naming or scoring a hand. New things a person can enter must be a `Step`, or Undo and replays will break.
- All SQL goes in `src/db/store.ts` and must work on both drivers. After editing `schema.ts`, run `npm run db:generate` and commit `drizzle/` and `src/db/migrations.ts`. Never edit a released migration.
- Casino games live in `src/core/casino`. A new one implements the functions `play.ts` calls and gets a level list, coaches, regulars, questions and a board in `src/ui/house-boards.ts`. Advice may use `visible(g)`, never `g.dealer[1]` or `g.shoe`.
- Casino ratings follow decisions and answers, never winnings.
- Family games live in `src/core/family`, one pure engine each, with a `manual` flag for real cards. Hints and opponents go through the `think…` functions, which must not read hidden cards.
- The colour game is called Last Card and has its own art. Keep the Uno name and look out of it.
- Write text in English in the code. French is `src/i18n/fr.ts`, keyed by that English with `{0}` where a value goes; `src/i18n/index.ts` swaps it on the page. New or changed text needs a French line, or `tests/unit/french.test.ts` fails. Text joined from pieces is only caught in the browser: `SAID=/tmp/said.txt npx playwright test && npm run french /tmp/said.txt`.
- Words drawn on the table need `tr()`. Names people type go through `keepName()` so they are never translated.
- Scores from `eval.ts` are "higher wins" for every game, including low ones.
- Changing `src/core/ai`? Run `npm run calibrate` and update `docs/calibration.md`. Level order must hold.
- Moods reach the bots only as a `Tone` from `toneOf()`. After changing `src/core/mind.ts`, check level order with `npm run calibrate -- nlhe 1500 moods`.
- Colours: use the variables, never a fixed colour, or a theme will break. `tests/e2e/style.spec.ts` checks contrast in all six.
- Decks and characters show invented people only. No real athletes, clubs, leagues or logos.
- Text goes through `h()` as text nodes. Do not use `innerHTML` with anything a person typed.
- A new CDN library needs an entry in `vite.config.ts` (URL, hash, external) and in the service worker rules if it is not on jsDelivr.

## Secrets

- `.root-secret` is the break-glass key. It is git-ignored. Never commit, print or paste it.
- `src/config/root-trust.json` is public by design. Only `npm run root:rotate` may change it, and that cancels all open invitations.
- `tests/e2e/test-break-glass.txt` opens only the `dist-e2e` build. Never point the real build at `test-trust.json`.

## Style

- Interface text: plain words, sentence case, says what happens. No shouting labels.
- Colours are the variables at the top of `src/ui/styles.css`. Phone first: check 390 px wide and landscape.
- Only open-source dependencies with a permissive licence. Art must be CC0 or credited.

## Helpers

Agents in `.claude/agents`: `rules-referee`, `ai-tuner`, `table-designer`, `security-reviewer`.
Skills in `.claude/skills`: `poker-rules`, `tune-bots`, `release`.
