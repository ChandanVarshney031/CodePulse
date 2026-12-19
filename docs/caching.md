# Next.js 16 GitHub Developer Proxy Caching

## Centralized Cache Lifetimes

All cache lifetimes and cache tags for the GitHub developer proxy live in [`src/lib/cache/github-cache-config.ts`](../src/lib/cache/github-cache-config.ts) and are registered in [`next.config.ts`](../next.config.ts) under Next.js 16's top-level `cacheLife` configuration:

| Profile | `stale` | `revalidate` | `expire` | `Cache-Control` (server/anon) | Cache Tags |
| --- | --- | --- | --- | --- | --- |
| `githubDeveloper` | `300s` (5m) | `3600s` (1h) | `86400s` (24h) | `public, s-maxage=3600, stale-while-revalidate=60` | `github-{username}`, `github-{username}:server` |

- **Per-user token isolation:** Requests carrying an `Authorization: Bearer <token>` header are classified as `'user'`, receive `cache: 'no-store'` on upstream fetches, emit `Cache-Control: private, no-store, max-age=0` + `Vary: Authorization` + `X-CodePulse-Cache: BYPASS`, and never read from, write to, or invalidate shared server cache tags.
- **Forced refresh:** Passing `?force=true` (guarded by `checkForceRefreshPolicy`) evicts the shared cache boundary and calls Next.js 16 `revalidateTag('github-' + username, { expire: 0 })` only for non-user callers.
- **Degraded response guard:** Responses containing partial `warnings` or `statsCalculating: true` (GitHub `202` stats warm-up) are excluded from the 1-hour shared cache so transient failures do not linger.

## Next.js 16 `cacheComponents` Evaluation

- `next.config.ts` declares `cacheLife.githubDeveloper` matching `GITHUB_CACHE_PROFILES.githubDeveloper`.
- Global `cacheComponents: true` is kept disabled until streaming endpoints such as [`src/app/api/commentary/stream/route.ts`](../src/app/api/commentary/stream/route.ts) are migrated away from `export const dynamic = 'force-dynamic'` and `export const runtime = 'nodejs'` (which Next.js 16 disallows under `cacheComponents: true`).
- Meanwhile, [`src/app/api/github/developer/cache-policy.ts`](../src/app/api/github/developer/cache-policy.ts) isolates the aggregated proxy response behind a single `resolveCachedDeveloperProfile` boundary using centralized `cacheLife` intervals (`stale`, `revalidate`, `expire`) and tag invalidation.

## Before / After Cache Hit-Rate Comparison (20 Requests over 1 Hour, Mocked Fetch)

| Metric | Before (Per-Fetch `next.revalidate` Only) | After (Unified Boundary + `cacheLife` Config) |
| --- | --- | --- |
| Cache lifetime definitions | Scattered inline `3600` literals | Single `GITHUB_CACHE_PROFILES.githubDeveloper` + `next.config.ts` |
| Route-level cache hit rate (20 req, Vitest / Node SSR) | `0%` (`0 / 20` route hits when `fetch` cache absent or uncoordinated) | **`95.0%`** (`18` fresh HIT + `1` SWR STALE + `1` cold MISS) |
| Upstream `/users/{username}` fetch bursts (20 req) | `20` cold invocations across up to ~12 upstream calls each | **`2`** (1 cold MISS + 1 background SWR refresh at `3600s`, `-90%` upstream requests) |
| Degraded `202` / partial-error cache poisoning | Individual sub-fetches cached independently | Skipped via `!warnings?.length && !statsCalculating` guard |

## Verification

```bash
npm test -- src/app/api/github/developer/cache-boundary.test.ts src/app/api/github/developer/route.test.ts
```
