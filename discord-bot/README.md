# CodePulse Discord Bot (`@codepulse/discord-bot`)

Official Discord Interactions application for **CodePulse**. Developer communities can check ranks, share GitHub stats, and challenge friends to coding battles directly inside Discord.

## Slash Commands

| Command | Description | Parameters |
| :--- | :--- | :--- |
| `/rank` | Returns a rich embed with **Level**, **XP progress**, **Global Rank**, **Tier**, and **Battle ELO** | `user` (optional Discord mention, defaults to caller) |
| `/stats` | Returns a rich embed with **Level**, **XP**, **Rank**, commits, PRs, stars, streak, repos, followers, and top languages | `user` (optional Discord mention, defaults to caller) |
| `/battle` | Challenges another linked developer to a CodePulse battle with head-to-head history and a launch link | `opponent` (required Discord mention), `category` (optional) |

- If a Discord user has **not** linked their CodePulse profile yet, every command replies ephemerally with a step-by-step link prompt pointing to CodePulse **Settings → Integrations → Discord**.
- Commands are rate-limited per Discord user (default: `5` requests per `60s` sliding window).

---

## 1. Discord Developer Portal Setup

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
2. Copy the **Application ID** (`DISCORD_APPLICATION_ID`) and **Public Key** (`DISCORD_PUBLIC_KEY`) from **General Information**.
3. Open **OAuth2 → General**:
   - Copy **Client ID** (`DISCORD_CLIENT_ID`) and **Client Secret** (`DISCORD_CLIENT_SECRET`).
   - Add the CodePulse OAuth callback URL to **Redirects**, e.g.:
     - Local development: `http://localhost:3001/api/v1/integrations/discord/oauth/callback`
     - Production: `https://<your-api-domain>/api/v1/integrations/discord/oauth/callback`
4. Open **Bot**:
   - Click **Reset Token** and copy the token (`DISCORD_BOT_TOKEN`) for deploying slash commands.
5. Invite the bot to a server using **OAuth2 → URL Generator** with scopes `bot` and `applications.commands`.

---

## 2. Environment Variables

### Backend (`backend/.env`)

```env
DISCORD_CLIENT_ID=your-discord-client-id
DISCORD_CLIENT_SECRET=your-discord-client-secret
DISCORD_CALLBACK_URL=http://localhost:3001/api/v1/integrations/discord/oauth/callback
DISCORD_OAUTH_STATE_SECRET=change-me-to-a-long-random-secret
FRONTEND_URL=http://localhost:3000
```

### Discord Bot (`discord-bot/.env` or environment)

```env
DISCORD_APPLICATION_ID=your-discord-application-id
DISCORD_PUBLIC_KEY=your-64-hex-char-ed25519-public-key
DISCORD_BOT_TOKEN=your-bot-token-for-command-registration
DISCORD_GUILD_ID=optional-guild-id-for-instant-slash-command-updates
CODEPULSE_API_URL=http://127.0.0.1:3001/api/v1
CODEPULSE_APP_URL=https://code-pulse-three.vercel.app
DISCORD_BOT_PORT=3005
DISCORD_BOT_RATE_LIMIT_MAX=5
DISCORD_BOT_RATE_LIMIT_WINDOW_MS=60000
```

---

## 3. Build, Deploy Slash Commands & Run

From `discord-bot/` (requires Node.js 20+):

```bash
# 1. Compile TypeScript
npm run build

# 2. Register /rank, /stats, and /battle with Discord
npm run deploy-commands

# 3. Start the Ed25519-verified Interactions HTTP server
npm start
```

Expose `http://localhost:3005/interactions` over HTTPS (e.g., `cloudflared tunnel --url http://localhost:3005` or your production URL) and paste that `/interactions` URL into **Discord Developer Portal → General Information → Interactions Endpoint URL**.

---

## 4. Linking & Revoking Discord Accounts

1. Sign in to CodePulse and navigate to **Settings → Integrations**.
2. Click **Connect** on the **Discord** integration card to authorize via Discord OAuth (`identify` scope only, CSRF-protected via single-use signed HttpOnly state cookie).
3. To revoke access at any time, return to **Settings → Integrations** and click **Disconnect** (`DELETE /api/v1/integrations/discord`). Subsequent slash commands immediately treat the Discord user as unlinked.

---

## 5. Running Tests

```bash
npm test
```
