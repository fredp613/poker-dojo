---
name: release
description: Ship a new version to GitHub Pages and check that it works. Use when asked to deploy, release or publish.
---
# Release

1. `npm run test:all` passes locally.
2. If dependencies changed, check the CDN files exist: open each `cdn.jsdelivr.net` address in `dist/index.html`. A missing file or a hash mismatch stops the app.
3. If `public/sw.js` caching rules or files under `public/art` changed, raise the number in `CACHE`, because art is cached for good.
4. Confirm that `git status` does not show `.root-secret`.
5. Push to `main`. The workflow tests, builds and deploys.
6. Open the live site in a private window: sign-in appears, no console errors, and a hand deals in 2D and 3D.

To undo a release, revert the commit and push. Player data is in each browser, so never ship a migration that cannot read older data.
