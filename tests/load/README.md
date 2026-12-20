# CodePulse k6 Load Tests

Load and burst benchmarks for the **README badge endpoint** (`GET /api/badge/[username]`) and **GitHub developer / compare proxy** (`GET /api/github/developer`).

Tests run deterministically against a local mocked GitHub upstream ([`mock-github-upstream.mjs`](./mock-github-upstream.mjs)) and CodePulse's in-memory / Next.js caches — **no real GitHub token is required or used**.

---

## Latency & Error-Rate Budgets

| Scenario / Endpoint | Peak VUs | Stage Profile | p95 Latency Budget | p99 Latency Budget | Error-Rate Budget (`http_req_failed`) | Check Pass Rate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`badge_burst`** (`GET /api/badge/:username`) | 50 VUs | `10s → 20 VUs`, `25s → 50 VUs`, `10s → 0` | **`< 250 ms`** | **`< 500 ms`** | **`< 1.0%`** (`rate < 0.01`) | **`> 99%`** |
| **`developer_compare`** (`GET /api/github/developer`) | 30 VUs | `10s → 15 VUs`, `25s → 30 VUs`, `10s → 0` | **`< 500 ms`** | **`< 1000 ms`** | **`< 1.0%`** (`rate < 0.01`) | **`> 99%`** |

### Caching & Mock Upstream Design
- **Badge route (`src/app/api/badge/[username]/route.ts`)**: Maintains a bounded in-memory TTL cache (5 minutes, max 500 entries, `X-Badge-Cache: HIT | MISS`) in addition to `Cache-Control: public, max-age=3600, s-maxage=7200` so README image bursts avoid hammering backend or upstream GitHub endpoints.
- **Developer proxy (`src/app/api/github/developer/route.ts`)**: Server/anonymous requests share the 1-hour Next.js `revalidate: 3600` cache, while 10% of `developer.k6.js` iterations inject a synthetic dummy `Bearer mock-user-token-<vu>` header to verify the uncached private `Cache-Control: private, no-store` path without real GitHub credentials.
- **Mock Upstream (`tests/load/mock-github-upstream.mjs`)**: Serves GitHub REST (`/users/:username`, `/users/:username/repos`, `/search/*`, `/events/public`), GraphQL (`/graphql`), and contributions (`/:username.json`) on port `4010` via `GITHUB_API_BASE_URL` and `GITHUB_CONTRIBUTIONS_API_URL`.

---

## Running Locally Against Docker Compose

### Option 1: Full Docker Compose Stack (No local k6 install required)

```bash
# 1. Start PostgreSQL, Redis, Mailpit, Mock GitHub Upstream, Backend, and Frontend
docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml up -d --build

# 2. Run the combined badge + developer k6 suite inside the load profile container
docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml \
  --profile load run --rm k6 run /scripts/suite.k6.js

# Or run individual scripts:
docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml \
  --profile load run --rm k6 run /scripts/badge.k6.js

docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml \
  --profile load run --rm k6 run /scripts/developer.k6.js

# 3. Tear down stack when finished
docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml down
```

### Option 2: Host `k6` CLI Against Docker Compose

```bash
docker compose -f docker-compose.dev.yml -f tests/load/docker-compose.load.yml up -d --build
BASE_URL=http://127.0.0.1:3000 k6 run tests/load/suite.k6.js
```

---

## CI Execution Policy (Manual & Scheduled Only)

Load tests are intentionally **excluded from the default pull-request and push CI workflow** (`.github/workflows/ci.yml`). Instead, `.github/workflows/load-test.yml` runs strictly on:
- Manual trigger (`workflow_dispatch`, with configurable VU counts), or
- Weekly schedule (`cron: '0 3 * * 0'`).

---

## Baseline Setup Verification Notes

- Verified `src/app/api/badge/[username]/route.test.ts` (including `X-Badge-Cache: MISS` → `HIT` burst caching and `GITHUB_API_BASE_URL` routing) via Vitest.
- Verified `tests/load/mock-github-upstream.mjs` locally against all mocked GitHub REST, GraphQL, and contribution endpoints used by `/api/badge/[username]` and `/api/github/developer` with zero real GitHub tokens.
- Verified `tests/load/docker-compose.load.yml` and `.github/workflows/load-test.yml` configuration and threshold definitions (`p(95) < 250ms` badge, `p(95) < 500ms` developer, `< 1%` error rate).
