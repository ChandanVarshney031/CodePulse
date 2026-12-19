# CodePulse CLI (`codepulse`)

Check GitHub developer stats, coding streaks, and global CodePulse rank straight from your terminal.

## Run with `npx`

```bash
npx codepulse stats octocat
npx codepulse streak octocat
npx codepulse rank octocat
```

## JSON Output (for scripts)

```bash
npx codepulse stats octocat --json
npx codepulse streak octocat --json
npx codepulse rank octocat --json
```

## Options

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--json` | `false` | Print stable JSON to `stdout` instead of a formatted table |
| `-u, --api-url <url>` | `https://code-pulse-three.vercel.app` (or `CODEPULSE_API_URL`) | Override the CodePulse API base URL (e.g. `http://localhost:3000`) |
| `-t, --timeout <ms>` | `10000` | Request timeout in milliseconds |

## Exit Codes

- `0`: Request succeeded and output was printed to `stdout`.
- `1`: Unknown user (`404`), invalid username/arguments, network failure, or request timeout (`stderr` describes the error).

## Publishing to npm

```bash
cd cli
npm run build
npm publish --access public
```
