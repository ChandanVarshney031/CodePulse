# CodePulse Operations Runbook

Operational troubleshooting guide for recurring incidents across **GitHub API tokens & rate limits**, **Prisma database migrations**, **local port conflicts**, and **Redis connectivity**.

> [!CAUTION]
> Never paste real Personal Access Tokens, database passwords, or JWT secrets into logs, issues, or pull requests. Replace `<TOKEN>` placeholders locally when running diagnostic commands.

---

## Quick Reference Matrix

| Scenario | Typical Symptom | Primary Component |
| :--- | :--- | :--- |
| [1. Shared GitHub Token Revoked / Rotation](#1-shared-github-token-revoked--rotation) | `401 Bad credentials`, missing repo/gist data, sudden 60 req/hr limit | `GITHUB_TOKEN` (Frontend Proxy / Docker / Vercel) |
| [2. GitHub Rate-Limit Exhaustion](#2-github-rate-limit-exhaustion) | HTTP `429` / `403`, `X-RateLimit-Remaining: 0`, partial profile warnings | `/api/github/*` routes & GitHub API |
| [3. Failed Database Migrations](#3-failed-database-migrations) | Backend container exits on boot, Prisma `P3009` / `P3005` / `P1001` | `backend/prisma/migrations` & PostgreSQL |
| [4. Occupied Local Ports](#4-occupied-local-ports) | `EADDRINUSE` (`3000`/`3001`), `port is already allocated` (`5432`/`6379`) | Host processes & Docker Compose |
| [5. Redis Connection Errors](#5-redis-connection-errors) | `ECONNREFUSED 127.0.0.1:6379`, `WRONGPASS`, BullMQ/cache timeouts | `RedisService`, BullMQ, `docker-compose.dev.yml` |

---

## 1. Shared GitHub Token Revoked / Rotation

### Symptoms
- Developer comparison, repository inspector, gists, or profile proxy routes (`/api/github/developer`, `/api/github/gists`, `/api/github/repository-inspector`) return `401`, partial data warnings, or degrade to GitHub's unauthenticated 60 requests/hour IP quota.
- Server logs report `Bad credentials` from `https://api.github.com`.

### Diagnosis Commands
Verify whether the active token is valid against GitHub without printing the secret value:

```bash
# Test a candidate or loaded token (returns 200 if valid, 401 if revoked/expired)
curl -s -o /dev/null -w "HTTP %{http_code}\n" \
  -H "Authorization: Bearer <NEW_OR_CURRENT_GITHUB_TOKEN>" \
  https://api.github.com/user

# Inspect remaining quotas for the token
curl -s -H "Authorization: Bearer <NEW_OR_CURRENT_GITHUB_TOKEN>" \
  https://api.github.com/rate_limit | grep -E '"limit"|"remaining"|"reset"'

# Verify CodePulse frontend GitHub proxy health locally
curl -i "http://localhost:3000/api/github/developer?username=octocat"
```

Create a replacement fine-grained or classic read-only GitHub PAT (with `public_repo` / `read:user` scope only, minimal privileges), then rotate it per environment below.

### Resolution — Rotate Token

#### A. Local Development (`.env.local` / `.env`)
1. Update `GITHUB_TOKEN` in root `.env.local` (or `.env`):
   ```env
   GITHUB_TOKEN=<REPLACE_WITH_NEW_GITHUB_PAT>
   ```
2. If using GitHub OAuth sign-in in the backend (`backend/.env`), keep `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` updated there as well (OAuth app secrets are separate from `GITHUB_TOKEN`).
3. Restart the Next.js dev server so `process.env.GITHUB_TOKEN` is reloaded:
   ```bash
   # Stop running dev server (Ctrl+C), then restart
   npm run dev
   ```
4. Confirm proxy succeeds:
   ```bash
   curl -s -o /dev/null -w "HTTP %{http_code}\n" \
     "http://localhost:3000/api/github/developer?username=octocat&force=true"
   ```

#### B. Docker Compose (`docker-compose.dev.yml`)
`docker-compose.dev.yml` injects `GITHUB_TOKEN` from the root `.env` file into the `frontend` service.
1. Update `GITHUB_TOKEN` in the root `.env` file:
   ```env
   GITHUB_TOKEN=<REPLACE_WITH_NEW_GITHUB_PAT>
   ```
2. Recreate the affected containers so the new environment variable takes effect:
   ```bash
   docker compose -f docker-compose.dev.yml up -d --force-recreate frontend backend
   ```
3. Verify the container picked up the new token status (without printing the value) and check logs:
   ```bash
   docker compose -f docker-compose.dev.yml exec frontend node -e "console.log('GITHUB_TOKEN set:', Boolean(process.env.GITHUB_TOKEN))"
   docker compose -f docker-compose.dev.yml logs --tail=30 frontend
   ```

#### C. Vercel Production / Preview Deployments
1. **Via Vercel CLI**:
   ```bash
   # Remove old value (optional if overwriting) and add the new token
   vercel env rm GITHUB_TOKEN production
   vercel env add GITHUB_TOKEN production

   # Trigger a fresh deployment so serverless/edge routes load the new env var
   vercel --prod
   ```
2. **Via Vercel Dashboard**:
   - Open **Project Settings → Environment Variables**.
   - Edit `GITHUB_TOKEN` for **Production** (and **Preview** if applicable).
   - Open **Deployments → Redeploy** on the latest production deployment (updating an env var alone does not apply to already-built deployments until redeployed).
3. Verify the deployed proxy responds cleanly:
   ```bash
   curl -i "https://code-pulse-three.vercel.app/api/github/developer?username=octocat"
   ```

---

## 2. GitHub Rate-Limit Exhaustion

### Symptoms
- `/api/github/developer` or `/api/github/gists` returns HTTP `429` (`Rate limit exceeded`) or degraded responses missing GraphQL/search metrics.
- Response headers include `Retry-After` or GitHub upstream errors mention `API rate limit exceeded` / `secondary rate limit`.
- Sudden exhaustion usually happens when `GITHUB_TOKEN` is unset (falling back to 60 req/hr per shared IP) or when `?force=true` bypasses the 1-hour server cache repeatedly.

### Diagnosis Commands

```bash
# Check GitHub core, search, and graphql quotas for the server token
curl -s -H "Authorization: Bearer <GITHUB_TOKEN>" \
  https://api.github.com/rate_limit

# Check unauthenticated IP quota (if GITHUB_TOKEN is missing)
curl -s https://api.github.com/rate_limit

# Check proxy headers returned by CodePulse (token class & force-refresh Retry-After)
curl -I "http://localhost:3000/api/github/developer?username=octocat"

# Convert GitHub UNIX reset timestamp to readable local/UTC time
date -d @<RESET_EPOCH_SECONDS> -u
```

### Resolution
1. **Ensure `GITHUB_TOKEN` is configured**: Authenticated requests receive **5,000 core req/hr** (and dedicated GraphQL/Search budgets) instead of 60 req/hr. See [Token Rotation](#1-shared-github-token-revoked--rotation).
2. **Wait for quota reset or stop cache-busting loops**:
   - Check the `reset` epoch in `https://api.github.com/rate_limit` and avoid hitting `?force=true` in scripts or automated checks (`checkForceRefreshPolicy` throttles force-refresh calls).
3. **Use a user-scoped token for heavy `/compare` sessions**:
   - Callers on `/compare` can supply a personal GitHub token in the UI (`Authorization: Bearer <USER_TOKEN>`); CodePulse isolates user-token requests from the shared `server` cache.
4. **Verify Redis & Next.js caching**:
   - Confirm Redis is healthy so backend cached responses reduce upstream GitHub API calls (see [Redis Connection Errors](#5-redis-connection-errors)).

---

## 3. Failed Database Migrations

### Symptoms
- Backend fails during startup (`backend/scripts/docker-dev-entrypoint.sh`) at `npx prisma migrate deploy`.
- Prisma exits with errors such as:
  - `P3009`: A previous migration failed and left `_prisma_migrations` in an unfinished state.
  - `P3005`: The database schema is not empty (e.g., created previously with `db push` instead of `migrate deploy`).
  - `P1001`: Can't reach database server at `localhost:5432` or `postgres:5432`.

### Diagnosis Commands

```bash
# Check pending/failed Prisma migrations from backend/
cd backend
npx prisma migrate status

# Verify PostgreSQL is reachable
pg_isready -h localhost -p 5432 -U devbattle -d devbattle_db

# Inspect recent rows in _prisma_migrations (Docker Compose)
docker compose -f docker-compose.dev.yml exec postgres \
  psql -U devbattle -d devbattle_db \
  -c "SELECT migration_name, started_at, finished_at, rolled_back_at, left(logs, 120) AS error_summary FROM _prisma_migrations ORDER BY started_at DESC LIMIT 10;"
```

### Resolution
1. **If PostgreSQL is not running (`P1001`)**:
   ```bash
   docker compose -f docker-compose.dev.yml up -d postgres
   ```
   Wait until `pg_isready` reports `accepting connections`, then re-run `npx prisma migrate deploy`.
2. **If a migration failed mid-execution (`P3009`)**:
   - Inspect the `logs` column from `_prisma_migrations` above and fix any SQL/schema issue or verify whether partial DDL was applied.
   - If the failed migration did **not** complete and should be retried:
     ```bash
     cd backend
     npx prisma migrate resolve --rolled-back "<migration_folder_name>"
     npx prisma migrate deploy
     ```
   - If the DDL changes were already manually applied cleanly:
     ```bash
     cd backend
     npx prisma migrate resolve --applied "<migration_folder_name>"
     npx prisma migrate deploy
     ```
3. **If local dev DB was initialized with `db push` (`P3005`)**:
   - Only for **local disposable databases**, reset and re-apply migrations cleanly with idempotent seed data:
     ```bash
     cd backend
     npx prisma migrate reset
     ```
   - Never run `migrate reset` against staging or production databases; baseline existing schemas with `prisma migrate resolve --applied` instead.
4. **Regenerate client and verify seed**:
   ```bash
   cd backend
   npx prisma generate && npx prisma migrate deploy && npx prisma db seed
   ```

---

## 4. Occupied Local Ports

CodePulse local services use the following host ports:

| Port | Service |
| :--- | :--- |
| `3000` | Next.js frontend (`npm run dev` / Docker `frontend`) |
| `3001` | NestJS backend API (`npm run start:dev` / Docker `backend`) |
| `5432` | PostgreSQL 16 (`docker-compose.dev.yml`) |
| `6379` | Redis 7 (`docker-compose.dev.yml`) |
| `1025` / `8025` | Mailpit SMTP / Web UI (`docker-compose.dev.yml`) |

### Symptoms
- `Error: listen EADDRINUSE: address already in use :::3000` or `:::3001`.
- Docker fails with `Bind for 0.0.0.0:5432 failed: port is already allocated`.
- Running both `docker-compose.dev.yml` and `backend/docker-compose.yml` simultaneously causes port collisions.

### Diagnosis Commands

```bash
# Identify processes bound to CodePulse ports
ss -tlnp | grep -E ':(3000|3001|5432|6379|1025|8025)\b'

# Alternative using lsof
lsof -nP -iTCP:3000,3001,5432,6379 -sTCP:LISTEN

# Check running Docker containers across compose projects
docker ps --format "table {{.Names}}\t{{.Ports}}\t{{.Status}}"
```

### Resolution
1. **Stop duplicate Docker Compose stacks**:
   ```bash
   docker compose -f backend/docker-compose.yml down
   docker compose -f docker-compose.dev.yml down
   ```
   Then start only the stack you intend to use (`docker compose -f docker-compose.dev.yml up -d`).
2. **Stop conflicting host processes**:
   - If a local system `postgresql` or `redis-server` service owns `5432` or `6379`:
     ```bash
     sudo systemctl stop postgresql redis-server
     ```
   - If a leftover Node/Next/Nest process holds `3000` or `3001`, inspect its PID from `lsof`/`ss` and stop it:
     ```bash
     kill <PID>
     ```
3. **Or run the frontend/backend on alternate ports locally**:
   ```bash
   PORT=3011 npm run start:dev --prefix backend
   npx next dev -p 3010
   ```

---

## 5. Redis Connection Errors

### Symptoms
- Backend logs show `[ioredis] Unhandled error event: Error: connect ECONNREFUSED 127.0.0.1:6379` or `getaddrinfo ENOTFOUND redis`.
- Auth errors: `WRONGPASS invalid username-password pair` or `NOAUTH Authentication required`.
- TLS errors on local setups (`ERR wrong version number` / `packet length too long`) when `REDIS_TLS=true` is pointed at a non-TLS local Redis container.
- BullMQ queues (`leaderboard-sync`, notification outbox) stall or OAuth state/rate-limiting falls back to in-memory stores.

### Diagnosis Commands

```bash
# Check local or containerized Redis health
redis-cli -h localhost -p 6379 ping

# Check Docker Redis container status and logs
docker compose -f docker-compose.dev.yml ps redis
docker compose -f docker-compose.dev.yml logs --tail=50 redis backend

# Inspect active Redis env values inside backend container (masks password presence only)
docker compose -f docker-compose.dev.yml exec backend node -e \
  "console.log({ REDIS_HOST: process.env.REDIS_HOST, REDIS_PORT: process.env.REDIS_PORT, REDIS_TLS: process.env.REDIS_TLS, HAS_PASS: Boolean(process.env.REDIS_PASSWORD) })"
```

### Resolution
1. **Redis container or service is stopped (`ECONNREFUSED`)**:
   ```bash
   docker compose -f docker-compose.dev.yml up -d redis
   docker compose -f docker-compose.dev.yml exec redis redis-cli ping
   ```
2. **Hostname mismatch (`ENOTFOUND redis` vs `127.0.0.1`)**:
   - Inside `docker-compose.dev.yml`, `backend` must use `REDIS_HOST=redis`.
   - When running the backend directly on the host (`npm run start:dev`), `backend/.env` must use `REDIS_HOST=localhost` (or `127.0.0.1`).
3. **TLS or password mismatch (`WRONGPASS`, `NOAUTH`, SSL packet error)**:
   - For local unencrypted Docker Redis (`redis:7`), set in `backend/.env`:
     ```env
     REDIS_HOST=localhost
     REDIS_PORT=6379
     REDIS_PASSWORD=
     REDIS_TLS=false
     ```
   - For managed cloud Redis (Upstash / Redis Cloud / Render), ensure `REDIS_TLS=true` and `REDIS_PASSWORD` (and `REDIS_USERNAME` if ACLs are enabled) match your provider credentials.
4. **Restart the backend after fixing Redis env**:
   ```bash
   docker compose -f docker-compose.dev.yml restart backend
   ```
