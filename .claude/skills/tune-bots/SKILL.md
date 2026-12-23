---
name: tune-bots
description: Measure and adjust bot strength. Use when changing anything in src/core/ai or adding a difficulty level.
---
# Tuning the bots

1. Baseline: `npm run calibrate -- nlhe 1000`, and the games you touched. Each deal is played twice with seats swapped. Output is big blinds per 100 hands with a standard error.
2. The knobs that matter most:
   - `likelihood()` in `ranges.ts`: how strong a raise or call looks. Too low and the bot pays off value bets.
   - `real[]` in `solver.ts`: how much weak hands lose on later streets. Too low and it calls too often.
   - `pool` in `solver.ts`: hands dealt before weighting. Too few and tight ranges collapse.
   - `BUDGET` in `bot.ts`: time against strength for levels 4 and 5.
   - `noise` in `simple()`: how human levels 1 to 3 are.
3. Repeat with the same seeds. Accept a change only if it beats two standard errors, then confirm with new seeds.
4. Sanity check advice in `tests/unit/ai.test.ts`: aces raise, seven-deuce folds, the best possible hand never folds.
5. Record the numbers in `docs/calibration.md`.
