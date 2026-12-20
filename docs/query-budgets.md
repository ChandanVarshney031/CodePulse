# Leaderboard & Profile Prisma Query Budgets

All list, leaderboard, and profile paths in `backend/src/modules/leaderboards` and `backend/src/modules/users` are bounded to constant `O(1)` database queries per request via materialized views, relation `include` batching, consolidated lookups, and microtask DataLoader / `groupBy` batching.

## Per-Request Query Budgets

| Endpoint / Resolver Method | Budget (Max Queries) | Measured Queries (`N = 20` users) | Strategy |
| --- | --- | --- | --- |
| `LeaderboardsService.getGlobalLeaderboard` (`GET /leaderboards/global`) | `<= 1` (`<= 2` on MV fallback) | `1` | Parameterized `$queryRaw` against `mv_leaderboard_global` |
| `LeaderboardsService.getIndiaLeaderboard` (`GET /leaderboards/india`) | `<= 1` (`<= 2` on MV fallback) | `1` | Parameterized `$queryRaw` filtered on normalized country |
| `LeaderboardsService.getFriendsLeaderboard` (`GET /leaderboards/friends`) | `<= 2` | `2` | `user.findUnique` + single `githubUser.findMany` (`IN`) |
| `LeaderboardsService.searchProfile` (`GET /leaderboards/user/:username`) | `<= 1` | `1` | Single `githubUser.findUnique` |
| `UsersService.findByUsername` (`GET /users/:username`) | `<= 6` | `6` | Single `user.findUnique` with `include` (`rating`, `stats`, `languages`, `repositories`, `activities`) |
| `UsersService.getProfile` (`GET /users/profile`) | `<= 8` | `8` | Single `user.findUnique` with `include` + `badges.badge` |
| `ProfileHistoryService.getProfileAt` (`GET /users/:username/history`) | `<= 2` | `2` | Single `user.findFirst({ OR: [id, username] })` + `developerProfileHistory.findFirst` |
| `UserResolver.developers` + `teamMetrics` (`N` users) | `<= 4` | `4` (`1` + `3`) | Tick-coalesced `user.findMany` + `repository.groupBy`, `battle.groupBy`, `userBadge.groupBy` |
| `GraphqlFederationGatewayService` `leaderboard(limit: 20)` | `<= 5` | `5` | `user.findMany` + per-request `EntityDataLoader` batches (`repos`, `battles`, `userBadges` + `badges`) |

## Before / After Measurements (Seeded PGlite + Prisma Query Event Logging)

Measured against PostgreSQL DDL (`prisma/schema.prisma`) with 20 seeded developers, 40 repositories, 10 completed battles, badges, languages, activities, and refreshed `mv_leaderboard_global`:

- **`UserResolver.developers(20)` + `teamMetrics` per developer:**
  - **Before:** `1 + 20 * 3 = 61` queries (`O(3N + 1)` — looping `repository.findMany`, `battle.count`, and `userBadge.count` per user).
  - **After:** `1 + 3 = 4` queries (`O(1)` — `user.findMany` with column `select` + 3 `groupBy` aggregations via `MicrotaskBatchLoader`).
- **`ProfileHistoryService.getProfileAt` (by username):**
  - **Before:** `3` queries (`user.findUnique` by `id` -> miss -> `user.findUnique` by `username` -> `developerProfileHistory.findFirst`).
  - **After:** `2` queries (`user.findFirst` with `OR: [{ id }, { username }]` -> `developerProfileHistory.findFirst`).

## Verification Command

```bash
cd backend
npm test -- --runTestsByPath src/modules/leaderboards/query-budget.spec.ts
```
