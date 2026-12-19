# CodePulse Browser Extension (Chrome & Firefox)

Displays a compact CodePulse standing card (Pulse score, global rank, current & peak streak, commits/stars, and coding habit) directly on `github.com/<username>` profile pages when the user has a CodePulse profile.

## Features

- **Automatic Profile Detection:** Renders only on GitHub user profile pages (`github.com/<username>`) and stays hidden on non-profile routes (repositories, organizations, settings) or when a user does not have a CodePulse profile.
- **Brief Local Caching:** Caches public CodePulse lookups briefly in `storage.local` (default: 5 minutes) to minimize redundant API calls while browsing.
- **Light & Dark Theme Support:** Uses isolated Shadow DOM styles synced with GitHub's `data-color-mode` / `prefers-color-scheme` so GitHub's layout is never broken in light or dark mode.
- **Configurable Options:** Disable or re-enable the overlay anytime, customize the CodePulse base URL (for self-hosted instances), adjust cache TTL, or clear cached entries.
- **Strict Privacy:** Requests omit cookies and credentials (`credentials: "omit"`), and **no GitHub tokens, cookies, or personal browsing data are ever collected or transmitted**.

## Build Instructions

From the repository root (make sure root dependencies are installed via `npm install`):

```bash
cd extensions/browser
npm run build
```

This generates ready-to-load unpacked bundles for both browsers:

- Chrome (Manifest V3): `extensions/browser/dist/chrome/`
- Firefox (Manifest V3): `extensions/browser/dist/firefox/`

To build only one browser target or typecheck:

```bash
npm run build:chrome
npm run build:firefox
npm run typecheck
```

## Load in Chrome

1. Run `npm run build` in `extensions/browser`.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select `extensions/browser/dist/chrome`.
5. Visit any GitHub profile (e.g., `https://github.com/octocat`) to see the card.

## Load in Firefox

1. Run `npm run build` in `extensions/browser`.
2. Open `about:debugging#/runtime/this-firefox` in Mozilla Firefox (109+).
3. Click **Load Temporary Add-on...**.
4. Select `extensions/browser/dist/firefox/manifest.json`.
5. Visit any GitHub profile page on `github.com`.

## Extension Options

Click the CodePulse toolbar icon (or open Extension Options in `chrome://extensions` / `about:addons`) to:

- Toggle **Enable GitHub Profile Card** on or off (takes effect immediately on open GitHub tabs).
- Override the CodePulse URL (defaults to `https://code-pulse-three.vercel.app`).
- Set the cache duration in minutes or clear cached profiles.
