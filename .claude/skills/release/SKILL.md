---
name: release
description: Ship a new version to GitHub Pages and check that it works. Use when asked to deploy, release or publish.
---
# Release

1. The commit is on `main` and its "Full tests" run is green.
2. If dependencies changed, check the CDN files exist: open each `cdn.jsdelivr.net` address in `dist/index.html`. A missing file or a hash mismatch stops the app.
3. If `public/sw.js` caching rules or files under `public/art` changed, raise the number in `CACHE`, because art is cached for good.
4. Confirm that `git status` does not show `.root-secret`.
5. The green run opens or updates the pull request from `main` into `production`. Give the owner its link and wait: their approval merges and deploys it. Never approve, merge or push to `production` yourself.
6. Open the live site in a private window: sign-in appears, no console errors, and a hand deals in the overhead and face-to-face views.

To undo a release, revert the commit on `main`; it goes out through the same pull request. Player data is in each browser, so never ship a migration that cannot read older data.
