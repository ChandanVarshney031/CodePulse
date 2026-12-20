# Visual Regression Screenshot Tests

Playwright screenshot comparison tests guard the five primary pages across both **dark** and **light** themes using deterministic mocked API data, frozen timestamps (`2026-12-15T12:00:00.000Z`), and disabled CSS/Motion animations:

- `/dashboard` (`dashboard-dark.png`, `dashboard-light.png`)
- `/analytics` (`analytics-dark.png`, `analytics-light.png`)
- `/compare?user1=octocat&user2=torvalds` (`compare-dark.png`, `compare-light.png`)
- `/leaderboard` (`leaderboard-dark.png`, `leaderboard-light.png`)
- `/profile/octocat` (`profile-dark.png`, `profile-light.png`)

Baseline images are stored in `tests/visual/__screenshots__/`.

## Run Visual Regression Tests Locally

```bash
npm run test:visual
```

## Update Baselines (Single Command)

When an intentional UI or layout change alters one of the captured pages, regenerate all committed baseline PNGs in one command:

```bash
npm run test:visual:update
```

> Note: Baselines are generated on Linux headless Chromium (`Desktop Chrome`, `1280x800`, `deviceScaleFactor: 1`) matching `.github/workflows/visual-regression.yml`.
