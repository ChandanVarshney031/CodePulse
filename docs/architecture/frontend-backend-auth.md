## 5. Backend Deep Dive (NestJS)

### 5.1 Entry Point & Configuration

| File | Purpose |
|------|---------|
| [main.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/backend/src/main.ts) | Bootstraps the NestJS app. Sets global prefix `/api/v1`, enables CORS, adds validation pipe, transform interceptor, and Swagger docs at `/api/docs`. |
| [app.module.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/backend/src/app.module.ts) | Root module that imports all 18 feature modules. |

### 5.2 All 18 Backend Modules

```
backend/src/modules/
├── admin/          → Admin panel endpoints (user management, system stats)
├── analytics/      → Commit analytics, contribution graphs, activity trends
├── auth/           → GitHub OAuth login, JWT token generation & verification
├── badges/         → Badge system (Bronze → Diamond tiers, 5 categories)
├── battles/        → 1v1 developer battles (create, accept, score, winner)
├── challenges/     → Daily/Weekly/Monthly coding challenges with XP rewards
├── compare/        → Developer comparison logic (score calculation)
├── friends/        → Follow/unfollow system, friend suggestions
├── github/         → GitHub API integration via @octokit/rest
├── leaderboards/   → Global rankings by commits, stars, XP, etc.
├── levels/         → Level progression system (Level 1 → ∞)
├── notifications/  → In-app notifications (achievements, battles, friend requests)
├── reports/        → Developer report generation
├── search/         → Full-text search for users and repositories
├── settings/       → User preference management
├── sync/           → GitHub data synchronization service (pulls latest data)
├── users/          → User CRUD, profile management
└── xp/             → Experience Points system (earn XP for activities)
```

Each module follows the **NestJS Module Pattern**:
```
module-name/
├── module-name.module.ts      → Module definition (imports, providers, exports)
├── module-name.controller.ts  → HTTP route handlers (@Get, @Post, @Put, @Delete)
├── module-name.service.ts     → Business logic (injectable service)
└── dto/                       → Data Transfer Objects (request/response shapes)
```

### 5.3 Key Backend Services

| Service | What It Does |
|---------|-------------|
| **AuthService** | Handles GitHub OAuth flow. Exchanges OAuth code for GitHub access token, fetches user profile, creates/updates user in DB, signs JWT. |
| **SyncService** | Periodically syncs GitHub data. Uses `@octokit/rest` to pull repos, commits, PRs, issues, stars, followers, and languages. Stores everything in the database via Prisma. |
| **GithubService** | Direct GitHub API wrapper. Provides methods like `getUser()`, `getRepos()`, `getCommitActivity()`. |
| **XpService** | Calculates and awards XP for developer activities (commits, PRs, battles won). |
| **LevelsService** | Determines the user's level based on accumulated XP. Each level requires more XP than the last. |
| **BattlesService** | Manages 1v1 battles: creation, opponent matching, score calculation, and winner determination. |
| **LeaderboardsService** | Ranks all developers globally by various metrics (overall rating, commits, stars, XP). |
| **ChallengesService** | Creates and tracks daily/weekly/monthly challenges. Awards XP on completion. |
| **BadgesService** | Awards badges based on milestones (e.g., "100 Commits", "First PR Merged"). |
| **NotificationsService** | Creates in-app notifications for achievements, battles, level-ups, and friend requests. |

### 5.4 API Endpoint Prefix

All backend routes are prefixed with `/api/v1/`:
```
GET    /api/v1/users/:username
GET    /api/v1/analytics/:username
POST   /api/v1/battles
GET    /api/v1/leaderboards
GET    /api/v1/challenges
PUT    /api/v1/settings
...etc
```

Swagger documentation is available at: `http://localhost:3001/api/docs`

---

## 6. Database Architecture (PostgreSQL + Prisma)

### 6.1 Schema Overview

The database has **14 tables** managed by Prisma ORM:

```mermaid
erDiagram
    User ||--o{ Repository : "has many"
    User ||--o| DeveloperStats : "has one"
    User ||--o| DeveloperRating : "has one"
    User ||--o{ LanguageStat : "has many"
    User ||--o{ Activity : "has many"
    User ||--o{ Notification : "has many"
    User ||--o{ UserAchievement : "has many"
    User ||--o{ UserBadge : "has many"
    User ||--o{ UserChallenge : "has many"
    User ||--o{ Battle : "challenger/opponent"
    User ||--o{ Follows : "follower/following"
    Challenge ||--o{ UserChallenge : "has many"
    Achievement ||--o{ UserAchievement : "has many"
    Badge ||--o{ UserBadge : "has many"
```

### 6.2 Core Tables

| Table | Purpose | Key Fields |
|-------|---------|-----------|
| `users` | GitHub developer profiles | `githubId`, `username`, `name`, `avatar`, `bio`, `location`, `company`, `website` |
| `developer_stats` | Aggregated coding statistics | `totalCommits`, `totalPRs`, `totalIssues`, `totalStars`, `totalForks`, `streak`, `longestStreak`, `avgCommitsPerDay` |
| `developer_ratings` | Gamification ratings | `overall` (score), `level`, `xp`, `xpToNextLevel`, `rank`, `tier` (BRONZE→GRANDMASTER), `growthScore` |
| `repositories` | User's GitHub repositories | `name`, `language`, `stars`, `forks`, `commits`, `topics[]`, `url` |
| `language_stats` | Language usage breakdown | `name`, `percentage`, `linesOfCode`, `repos` |
| `battles` | 1v1 developer battles | `challengerId`, `opponentId`, `status`, `category`, `challengerScore`, `opponentScore`, `winnerId` |
| `challenges` | Coding challenges | `title`, `type` (DAILY/WEEKLY/MONTHLY), `difficulty`, `xpReward`, `target`, `expiresAt` |
| `user_challenges` | User progress on challenges | `progress`, `isCompleted`, `completedAt` |
| `achievements` | Achievement definitions | `title`, `rarity` (COMMON→LEGENDARY), `target`, `xpReward` |
| `user_achievements` | User's unlocked achievements | `progress`, `isUnlocked`, `unlockedAt` |
| `badges` | Collectible badge definitions | `name`, `tier` (BRONZE→DIAMOND), `category` |
| `user_badges` | User's earned badges | `earnedAt` |
| `activities` | Activity log/timeline | `type` (COMMIT/PR/ISSUE/REVIEW/STAR/FORK), `title`, `description`, `repository` |
| `notifications` | In-app notifications | `type` (ACHIEVEMENT/BATTLE/CHALLENGE/FRIEND/SYSTEM/LEVEL_UP), `title`, `message`, `isRead` |
| `follows` | Social graph (follower/following) | `followerId`, `followingId` |

### 6.3 Enums

| Enum | Values |
|------|--------|
| **Tier** | BRONZE, SILVER, GOLD, PLATINUM, DIAMOND, MASTER, GRANDMASTER |
| **ChallengeType** | DAILY, WEEKLY, MONTHLY, SEASONAL |
| **Difficulty** | EASY, MEDIUM, HARD, LEGENDARY |
| **Rarity** | COMMON, RARE, EPIC, LEGENDARY |
| **BadgeTier** | BRONZE, SILVER, GOLD, PLATINUM, DIAMOND |
| **BattleStatus** | PENDING, ACTIVE, COMPLETED, CANCELLED |
| **NotificationType** | ACHIEVEMENT, CHALLENGE, BATTLE, FRIEND, SYSTEM, LEVEL_UP |
| **ActivityType** | COMMIT, PULL_REQUEST, ISSUE, REVIEW, STAR, FORK, ACHIEVEMENT, LEVEL_UP |

---

## 7. External APIs & Data Sources

### 7.1 GitHub REST API (`api.github.com`)

| Endpoint | What It Fetches | Used In |
|----------|----------------|---------|
| `GET /users/{username}` | Basic profile: name, avatar, bio, location, followers, public_repos, created_at | Compare Page, Profile Page |
| `GET /users/{username}/repos?per_page=100` | All repositories: language, stars, forks, topics, description | Compare Page (Tech Stack Radar, Language Detection) |
| `GET /search/issues?q=type:pr+author:{username}` | Total Pull Requests count | Compare Page |
| `GET /search/issues?q=type:issue+author:{username}` | Total Issues count | Compare Page |
| `GET /search/commits?q=author:{username}` | Total Commits count | Compare Page |
| `GET /repos/{owner}/{repo}/stats/contributors` | Per-repo contribution stats: weekly additions, deletions, commits | Compare Page (Lines Added/Deleted accuracy) |
| `GET /users/{username}/events/public?per_page=50` | Recent public events with timestamps | Compare Page (Coding Habit: Night Owl/Early Bird detection) |

> [!NOTE]
> **Rate Limits:** Unauthenticated requests are limited to **60/hour** per IP. With a `GITHUB_TOKEN`, this increases to **5,000/hour**.

### 7.2 GitHub Contributions API (`github-contributions-api.deno.dev`)

| Endpoint | What It Fetches |
|----------|----------------|
| `GET /{username}.json` | Full contribution calendar data (365+ days). Used to calculate **Current Streak** and **Peak Streak**. |

> [!NOTE]
> This is a third-party open-source API hosted on Deno Deploy. It scrapes GitHub's contribution graph data and returns it as JSON.

### 7.3 GitHub API via Octokit (Backend)

The NestJS backend uses `@octokit/rest` (the official GitHub SDK) for authenticated server-side requests during the **Sync** process. This provides:
- Higher rate limits (5,000/hour with token)
- Access to private repository data (if user grants OAuth scope)
- Reliable pagination for large data sets

---

## 8. Internal API Routes (Next.js Server)

### 8.1 GitHub Developer Data Proxy

**File:** [route.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/src/app/api/github/developer/route.ts)

**Endpoint:** `GET /api/github/developer?username={username}&force={true|false}`

**What It Does:**
1. Receives a username from the frontend.
2. Checks if a valid `GITHUB_TOKEN` exists in `.env.local` (server-side) OR from the client's `Authorization` header.
3. Makes ~8 parallel requests to GitHub's REST API and the Contributions API.
4. Processes all raw data into a clean `DevData` object (score, persona, habit, global rank, tech stack, streak, etc.).
5. Returns the processed JSON to the frontend.

**Caching Behavior:**
- Normal requests are cached for **1 hour** (`revalidate: 3600`) using Next.js Data Cache.
- Each username gets its own cache tag: `github-{username}`.
- When `?force=true` is passed, `revalidateTag()` is called, which **deletes the old cached data** and fetches fresh data from GitHub.

**Data Processing Pipeline:**
```
GitHub API → Raw JSON → Process → Score Calculation → Persona Assignment
                                → Coding Habit Detection (time-of-day analysis)
                                → Global Rank Percentile
                                → Tech Stack Detection (framework scanning)
                                → Streak Calculation
                                → Lines of Code Estimation
                                    → Final DevData JSON → Frontend
```

### 8.2 Dynamic GitHub Profile SVG Badge Generator

**File:** [`src/app/api/badge/[username]/route.ts`](file:///src/app/api/badge/[username]/route.ts)

**Endpoint:** `GET /api/badge/:username`

**What It Does:**
1. Fetches developer metrics (Pulse score, global rank, tier/persona, commits, stars, PRs, streak) from the NestJS backend API or GitHub proxy.
2. Renders an ultra-crisp, dark-themed SVG badge (`495x195`) with rounded corners, glowing gradient borders, a circular score gauge, and a 2x2 stats grid.
3. Automatically escapes all XML entities (`&`, `<`, `>`, `"`, `'`) to prevent formatting breakage and XSS.
4. Serves with caching headers: `Cache-Control: public, max-age=3600, s-maxage=7200`.
5. Gracefully handles non-existent or invalid usernames with an elegant fallback SVG badge (status 200, SVG content-type), ensuring GitHub README embeds (`![CodePulse Badge](...)`) always render cleanly through GitHub Camo without broken image icons.

**Embed in GitHub README:**
```markdown
[![CodePulse Badge](https://codepulse.dev/api/badge/your-username)](https://codepulse.dev)
```

---

## 9. Authentication Flow

```mermaid
sequenceDiagram
    participant User
    participant Frontend as Next.js Frontend
    participant Backend as NestJS Backend
    participant GitHub as GitHub OAuth

    User->>Frontend: Click "Login with GitHub"
    Frontend->>Backend: GET /api/v1/auth/github (issues random state + HttpOnly cookie)
    Frontend->>GitHub: Redirect to github.com/login/oauth/authorize?client_id=...&state=yyy
    GitHub->>Frontend: Redirect back with ?code=xxx&state=yyy
    Frontend->>Backend: POST /api/v1/auth/github (code, state) + state cookie
    Backend->>Backend: Verify state matches cookie, not expired, and single-use
    Backend->>GitHub: Exchange code for access_token
    GitHub-->>Backend: access_token
    Backend->>GitHub: GET /user (with access_token)
    GitHub-->>Backend: User profile data
    Backend->>Backend: Create/Update user in PostgreSQL
    Backend->>Backend: Sign JWT with user data
    Backend-->>Frontend: { token: "eyJhbGciOi..." }
    Frontend->>Frontend: Store JWT in localStorage
    Frontend->>Backend: All subsequent requests include Authorization: Bearer {jwt}
```

**Key Technologies:**
- **Passport.js** + **passport-jwt** strategy on the backend
- **JWT** tokens signed by NestJS
- **localStorage** on the frontend for token persistence
- **Axios interceptor** in `api-client.ts` for automatic token injection

---

## 10. Caching & Performance Architecture

### 10.1 Multi-Layer Caching & Rate Limiting Strategy

```
┌──────────────────────────────────────────────────┐
│ Layer 1: React Query Client Cache (Browser)      │
│ • staleTime: 60 seconds                          │
│ • Prevents re-fetches on component remounts      │
│ • Automatic background refetch when stale        │
└──────────────┬───────────────────────────────────┘
               │
┌──────────────▼───────────────────────────────────┐
│ Layer 2: Next.js Data Cache (Server Proxy)       │
│ • revalidate: 3600 seconds (1 hour)              │
│ • Tagged by username (github-{username})          │
│ • Invalidated by Refresh button (force=true)     │
└──────────────┬───────────────────────────────────┘
               │
┌──────────────▼───────────────────────────────────┐
│ Layer 3: NestJS Backend Cache & Throttler        │
│ • @nestjs/throttler: 30-60 req/min (IP or User)  │
│ • @nestjs/cache-manager: 5–10 min TTL            │
│ • Invalidation: ?force=true or DELETE /cache/:id │
└──────────────┬───────────────────────────────────┘
               │
┌──────────────▼───────────────────────────────────┐
│ Layer 4: GitHub API (External)                   │
│ • Rate: 60/hr (no token) or 5,000/hr (with)     │
│ • Real-time data from GitHub                     │
└──────────────────────────────────────────────────┘
```

### 10.2 NestJS GitHub Proxy Routes & Caching Strategy

The NestJS backend provides dedicated cached and rate-limited endpoints for GitHub data under `/api/v1/github`:

| Endpoint | Cache Key | TTL | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/github/developer/:username` | `github:developer:{username}` | **5 minutes** (300s) | 30 req/min | Aggregated developer metrics (score, habit, persona, stats) |
| `GET /api/v1/github/profile/:username` | `github:profile:{username}` | **10 minutes** (600s) | 30 req/min | Public GitHub profile metadata |
| `GET /api/v1/github/repos/:username` | `github:repos:{username}:{limit}` | **5 minutes** (300s) | 30 req/min | Public repository metadata & statistics |
| `GET /api/v1/github/events/:username` | `github:events:{username}:{limit}` | **3 minutes** (180s) | 30 req/min | Recent public user activity events |
| `DELETE /api/v1/github/cache/:username` | All user keys | N/A | 10 req/min | Evicts all cached entries for the specified user |
| `POST /api/v1/github/sync` | `github:developer:{username}` | N/A | 10 req/min | Busts cache and syncs latest profile data |

### 10.3 Adaptive Rate Limiting (`@nestjs/throttler`)

- **Authenticated Users**: Rate limits are tracked and isolated per authenticated user ID (`user-{id}`) via JWT tokens.
- **Anonymous / Public Queries**: Tracked per client IP address (`ip-{ip}`), with automatic detection of `X-Forwarded-For` reverse proxy headers.
- **Protection**: Prevents quota exhaustion on upstream GitHub APIs during traffic surges; returns `HTTP 429 Too Many Requests` when limits are exceeded.

### 10.4 Cache Invalidation

| Trigger | What Happens |
|---|---|
| Normal Request | Checks cache → if valid (< TTL), returns cached data instantly with `cached: true` (0 GitHub API calls). |
| Refresh / Force (`?force=true` / `?refresh=true`) | Evicts the specified cache key → fetches fresh data from GitHub → caches fresh data with TTL. |
| Purge Endpoint (`DELETE /api/v1/github/cache/:username`) | Clears all cached keys for that developer across developer, profile, repos, and events. |
| TTL Expiration | Cache key automatically expires after 5–10 minutes, ensuring data freshnes without manual intervention. |

---

