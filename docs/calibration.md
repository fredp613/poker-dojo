# Bot strength, measured

Heads-up cash, 100 big blinds deep. Every deal is played twice with seats swapped. Figures are big blinds won per 100 hands by the first level named, with one standard error. A result under two standard errors is not proof of a difference.

| Game | Levels | Deals | Result | Proven? |
| --- | --- | ---: | ---: | --- |
| No-Limit Hold'em | 2 v 1 | 1,500 | 69 ± 9 | Yes |
| No-Limit Hold'em | 3 v 2 | 1,500 | 133 ± 20 | Yes |
| No-Limit Hold'em | 4 v 3 | 2,000 | 12 ± 11 | Not yet |
| No-Limit Hold'em | 5 v 4 | 2,000 | 31 ± 16 | Nearly |
| No-Limit Hold'em | 5 v 3 | 2,000 | 36 ± 13 | Yes |
| Limit Hold'em | 5 v 3 | 1,000 | 38 ± 4 | Yes |
| Short Deck | 5 v 3 | 1,500 | 58 ± 15 | Yes |
| Seven-Card Stud | 5 v 3 | 700 | 43 ± 5 | Yes |
| Razz | 5 v 3 | 700 | 17 ± 3 | Yes |
| 2-7 Triple Draw | 5 v 3 | 1,200 | 27 ± 8 | Yes |
| Five-Card Draw | 5 v 3 | 1,500 | 8 ± 7 | Not yet |
| Pot-Limit Omaha | 5 v 3 | 250 | 41 ± 33 | Not yet |
| Five-Card Omaha | 5 v 3 | 300 | 15 ± 29 | Not yet |
| Omaha Hi-Lo | 5 v 3 | 300 | 74 ± 28 | Yes |

## With moods on

The same matches, with both players also carrying the feelings of a random opponent after a rough or lucky hour (`npm run calibrate -- nlhe 1500 moods`).

| Game | Levels | Deals | Result | Proven? |
| --- | --- | ---: | ---: | --- |
| No-Limit Hold'em | 2 v 1 | 1,500 | 81 ± 10 | Yes |
| No-Limit Hold'em | 3 v 2 | 1,500 | 184 ± 23 | Yes |
| No-Limit Hold'em | 4 v 3 | 1,500 | 32 ± 15 * | Yes |
| No-Limit Hold'em | 5 v 4 | 2,500 | 24 ± 15 | Not yet |
| No-Limit Hold'em | 5 v 3 | 2,500 | 33 ± 10 | Yes |

\* Measured before the effect of moods on levels 4 and 5 was reduced. At full strength it had wiped out level 5's lead over level 4 (0 ± 17). The other games have not been measured with moods.

## Notes

The gap between levels 3 and 4 is the smallest. The Omaha games need several thousand deals to settle, because pots are large and each decision takes longer to work out.

The ratings shown beside each level (800 to 2000) are anchors for the player's Elo. They set the order and spacing, and were not fitted to these results.
