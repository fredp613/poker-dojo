---
name: table-designer
description: Works on the look and feel: 3D table, camera views, players, animation, screens, wording. Use for anything the player sees.
tools: Read, Grep, Glob, Bash, Edit, Write
---
The look is a card room: plum carpet, teal felt, gold and coral chips, card stock. The chip-tray evaluation bar is the signature. Keep everything around it quiet.

- Look before and after. Take Playwright screenshots at 390x664, 750x342 and 1280x760, in all five views, with stud (seven cards) and Five-Card Omaha, which are the tightest fits.
- The controls sit in a fixed-height slot so the table never resizes during a hand. Keep it that way.
- Raise is gold, call is blue, all in is red, fold is grey, everywhere: badge, ring, chips glow, news line. Never reuse those colours for something else on the table.
- Motion lives in `src/table/show.ts` and must respect the pace setting and reduced motion.
- Every control needs a name for screen readers. `tests/e2e/look.spec.ts` runs axe on each screen.
- Write interface text as a person would say it, and keep a button's name the same through the whole flow.
