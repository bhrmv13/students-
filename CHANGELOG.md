# Changelog

Version tiers (`vA.B.C.D`), most- to least-significant:

- **A** — major: e.g. a real map feature release, a database/backend connection, a new platform port.
- **B** — minor full-project: e.g. a huge redesign, a huge bug-fix sweep.
- **C** — significant: e.g. a new feature/page, a scoped redesign.
- **D** — every single update, no matter how small.

Bumping a tier resets every tier to its right to `0`. Each entry below corresponds to a git tag of the same name.

**Entry policy:** `D`-tier bumps don't get a changelog entry — the git commit message is the record for those. Only `C`/`B`/`A` bumps are logged here, with detail scaling up by tier: `C` entries stay brief (matching the style below), `B` entries go fuller, and `A` entries are the most thorough — a real milestone deserves a real write-up.

## v0.0.4.3 — 2026-07-23

Baseline entry marking the switch from filename-based versioning to git tags + this changelog. Repo structure simplified: the prototype now lives at `index.html` in the repo root (previously duplicated into a `docs/` folder to work around GitHub Pages' naming requirement — no longer needed since there's just one file now).

Recent feature history folded into this baseline:
- Login gate with demo credentials, first-run "this is a demo" notice, show/hide password toggle.
- Full theme system: Light / Dark / System / Daylight-cycle modes via Settings, with theme-aware logos (including the browser-tab favicon) and a dark-mode-safe color audit across the app.
- Header avatar replaced with an Options dropdown (profile, edit profile, notifications, settings, support, log out).
- Groups & Messages: per-chat message history (fixing chats not updating on switch), category filters, chat customization (nickname/colour/mute), add-by-BMU-ID/email.
- Mobile responsiveness pass: off-canvas sidebar drawers, single-pane sliding chat view with swipe-back gesture, stacked two-column layouts.
- Hosting moved from local-file sharing to GitHub Pages, after diagnosing that Telegram's in-app file preview (iOS Quick Look) doesn't run JavaScript at all.
