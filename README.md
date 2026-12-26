# Poker Dojo

Practise ten poker games and four casino games, and play five family card games, against AI opponents, on a 3D table, with coaches, live odds, graded decisions and an Elo-style rating. Play money only.

**Play:** https://fredp613.github.io/poker-dojo/ (by invitation)

## What is in it

- **Ten games:** No-Limit, Limit and Short Deck Hold'em, Pot-Limit Omaha, Five-Card Omaha, Omaha Hi-Lo, Seven-Card Stud, Razz, Five-Card Draw, 2-7 Triple Draw.
- **Your real table:** play with real cards and people, two to nine of you. Set names, chips and blinds, tap each player to enter their fold, call or bet, and enter the cards as they come. The odds, the coach, side pots, hand reviews and your rating all work as in a practice game. Hold'em, Omaha, Omaha Hi-Lo, five-card Omaha, short deck and limit.
- **A casino floor:** blackjack, roulette, craps and baccarat. Each has five tables with their own rules and stakes, four coaches, its own rating and regulars with betting systems of their own. The dealer asks what a croupier should know, and your answers count.
- **Five camera views**, from overhead to face to face with animated cartoon players, and eleven table designs. Try them mid-game and set a default.
- **Six themes:** Casino, 1920s, 1970s, High roller, Underground and Mafia, each with its own colours, headline font and table. A colour-blind mode works with all of them.
- **Ten decks:** five classics (large index, English, four-colour, jumbo, vintage) and five with invented characters (outlaws, basketball, hockey, gridiron, football). Four card sizes.
- **Family friendly:** 500 (43 cards, or the 46-card Quebec deck with two jokers), Crazy Eights, Last Card (our own colour-matching game), War and Solitaire. No betting. Every one plays against the app, or alongside real cards on your own table, with hints.
- **English and French:** pick a language in Settings or on the sign-in page. It is kept with your account, and a new player starts in the language of their browser.
- **Cards face down, if you like:** hold them to lift and look, as at a real table.
- **Players with feelings:** everyone has a personality, a mood and six meters that move with the game, and they needle each other. Tap a player to see, or to say something. You have a character too, and it grows steadier the more you play.
- **Full or minimal betting panel.** The table grows into the space.
- **Clear signals:** gold for a raise, blue for a call, grey for a fold, on the player, the chips and in one line of text.
- **Two modes:** single-table tournaments with rising blinds, and cash games with fixed stakes, rebuys and cash-out. Each has its own rating.
- **Five opponent levels**, from a loose home game to a real-time solver.
- **Eight ranked coaches.** They unlock as your best rating rises, and later ones show more of the numbers.
- **Coach's pick beside the bet buttons:** one tap plays it. The coach button gives the full reasoning and, when one exists, a riskier option that is still reasonable.
- **Live help you can switch off:** win percentage, a chip-tray evaluation bar, price to call, outs, chances of each hand.
- **Decision grading:** every choice is rated from Best to Blunder with its estimated cost, and each game gets a score out of 100.
- **Game review:** after any game, see your accuracy, the habits that cost you, and the key moments, then step through each hand on the table with every option graded.
- **Statistics:** rating history, accuracy, hands entered, aggression, showdowns, leaks, hand reviews.
- **Saved after every move.** Installs to a phone's home screen and works offline.

## Run it

Needs Node 22 or later.

```sh
npm install --legacy-peer-deps
npm run dev          # browser-only version with hot reload
npm run build && npm start   # Express version at http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit, property and API tests |
| `npm run test:e2e` | Browser tests (needs `npx playwright install chromium` once) |
| `npm run test:sanity` | The short check that runs before each deploy |
| `npm run test:all` | Types, all tests, production build |
| `npm run calibrate` | Plays the bot levels against each other |
| `npm run db:generate` | New migration after editing `src/db/schema.ts` |
| `npm run art` | Re-render cards and portraits |
| `npm run root:rotate` | Replace the root key. Cancels every unused invitation |

## Branches and deploys

| Branch | On every push | Publishes? |
| --- | --- | --- |
| `main` | Full test suite (pull requests into `main` run it too) | No |
| `production` | Sanity check, under a minute | Yes, to GitHub Pages |

1. Push work to `main`. The full tests run.
2. When they pass, a pull request from `main` into `production` opens by itself, or the open one is updated.
3. The repository owner reviews and **approves** it. It merges by itself, the sanity check runs and the site updates. Nobody else's approval counts.

This needs one repository setting: Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests".

## One codebase, two homes

| | GitHub Pages | Express server |
| --- | --- | --- |
| Database | SQLite in WebAssembly (sql.js), kept in the browser's IndexedDB | SQLite file (better-sqlite3) |
| ORM and queries | Drizzle, `src/db/store.ts` | The same file |
| Sign-in | Checked in the browser | Passport: password, passkey and root strategies |
| Progress | Stays on one device; move it with a backup file | Follows the account |

GitHub Pages only serves files, so Express and Passport cannot run there. The page has a `<meta name="backend">` tag that says which home it is in; Express changes it when it serves the page. See [docs/architecture.md](docs/architecture.md).

### Hosting the server version

Set the values in `.env.example` (as environment variables), run `npm run build`, then `npm start` behind HTTPS. `ORIGIN` must match the public address, because passkeys are tied to it.

## Accounts and invitations

1. An **admin**, or root with the **break-glass key** (Sign in, then Break-glass access), opens the Invite tab.
2. They choose **Player** or **Admin** and get a **link** and a separate **code**, valid for 1, 7 or 30 days. Admins confirm with their password.
3. The person opens the link, enters the code, picks a username and password, and must add a passkey. The account is not created until the passkey is confirmed.
4. Signing in needs both the password and the passkey.

Someone who already has an account becomes an admin by opening an admin invitation while signed in.

The break-glass key is never in the repository. What is there (`src/config/root-trust.json`) is root's public key, and a signing key encrypted with the break-glass key.

### Know the limits of the Pages version

- **It keeps honest people out, not determined ones.** All checks run in the visitor's browser, so someone technical could bypass them on their own device. They would reach an empty copy of the game: nobody else's data is on the site. Use the server version if access control has to hold.
- **An invitation is single-use per device,** because no server exists to remember it was used. To cancel one everywhere, add its ID to `public/revoked.json`. Adding an admin's own invitation ID cancels every invitation they made too.
- **Browsers can clear stored data.** Safari may do so after seven days without a visit unless the app is on the home screen. Settings has a backup button.

## How the AI works

- **Evaluator:** bitmask evaluator for high, short-deck, ace-to-five, deuce-to-seven and eight-or-better hands. Tested against the exact count of all 2,598,960 five-card hands and against `pokersolver`.
- **Hand reading:** deals opponents hundreds of possible hands and weights them with Bayes' rule by how well each fits their betting.
- **Levels 1 to 3:** Monte Carlo equity against pot odds, with shrinking amounts of human error.
- **Levels 4 and 5, coaches and grading:** CFR+ (Tammelin, 2014), solved live for the current betting round, over sampled ranges. Level 5 also applies ICM prize pressure in tournaments.
- **No peeking:** bots, odds and hints only receive `viewFor()`, which strips hidden cards and the deck. A test proves hidden cards cannot change a decision.

The solver looks at one betting round at a time and approximates later ones, so treat its values as strong guidance, not exact truth. Measured results are in [docs/calibration.md](docs/calibration.md).

### How the moods work

No language model is involved. Each player has a Big Five personality, which sets a resting mood through Mehrabian's pleasure, arousal and dominance weights. After every hand, wins, losses, bad beats and long waits push six meters, which then drift back. The layers follow [ALMA](https://alma.dfki.de/) (Gebhard, 2005). What causes tilt follows [Palomäki, Laakasuo and Salmela](https://doi.org/10.1007/s10899-012-9339-4): sensitivity to losses is the driver, and experience protects. The exact numbers are our own tuning.

Moods nudge a bot's play by a small, capped amount, so the difficulty levels keep their order. Characters are stored as JSON in the `characters` table. Turn moods off in Settings for the plain opponents.

## Credits

All open source. Card faces by [Adrian Kennard](https://www.me.uk/cards/) (CC0). The themed decks and table are original, and every person and team on them is invented. Portraits from [Notionists](https://heyzoish.gumroad.com/l/notionists) by Zoish via DiceBear (CC0). [Three.js](https://threejs.org), [sql.js](https://sql.js.org), [Drizzle](https://orm.drizzle.team), [Passport](https://www.passportjs.org), [SimpleWebAuthn](https://simplewebauthn.dev). Fonts: Rokkitt, Instrument Sans, Limelight, Shrikhand, Cinzel and Playfair Display SC (OFL), Special Elite (Apache 2.0).

MIT licence. Practice only: no real money, no prizes.
