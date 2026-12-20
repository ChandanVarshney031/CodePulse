# Frontend Content-Security-Policy & Security Headers

CodePulse configures strict browser security headers across [`next.config.ts`](../next.config.ts) and [`src/middleware.ts`](../src/middleware.ts) via the shared builder in [`src/lib/security/headers.ts`](../src/lib/security/headers.ts).

## Rollout Strategy (Report-Only First)

1. **Report-Only Collection (Default):**
   - By default (`CSP_ENFORCE` unset or `false`), the frontend emits `Content-Security-Policy-Report-Only` alongside `Reporting-Endpoints: csp-endpoint="/api/security/csp-report"` and `report-uri /api/security/csp-report`.
   - Browser violation reports (`application/csp-report` and `application/reports+json`) are ingested by [`src/app/api/security/csp-report/route.ts`](../src/app/api/security/csp-report/route.ts) so maintainers can inspect `GET /api/security/csp-report` before turning on blocking enforcement.
2. **Enforced Mode:**
   - Set `CSP_ENFORCE=true` (or `NEXT_PUBLIC_CSP_MODE=enforce`) to switch the header from `Content-Security-Policy-Report-Only` to `Content-Security-Policy`.

## Per-Request Script Nonces (No `'unsafe-inline'` for Scripts)

- On each request, [`src/middleware.ts`](../src/middleware.ts) generates a 128-bit cryptographic nonce (`generateCspNonce()`), sets `x-nonce` on the forwarded SSR request headers, and emits `'nonce-<nonce>' 'strict-dynamic'` in `script-src`.
- [`src/app/layout.tsx`](../src/app/layout.tsx) reads `x-nonce` via Next.js `headers()` and forwards it to `<Providers nonce={nonce}>` so `next-themes` (`ThemeProvider`) attaches the matching nonce to its bootstrap script without requiring `'unsafe-inline'` in `script-src`.

## Policy Directives & Rationale

| Header / Directive | Value | Purpose |
| --- | --- | --- |
| `default-src` | `'self'` | Restrict fallback origins to CodePulse itself. |
| `script-src` | `'self' 'nonce-<id>' 'strict-dynamic'` (`'unsafe-eval'` only when `NODE_ENV === 'development'`) | Blocks injected inline `<script>` tags and external third-party scripts while allowing Next.js + Three.js/R3F/ECharts/Recharts bundles via nonce propagation. |
| `style-src` | `'self' 'unsafe-inline'` | Supports Next fonts, Tailwind CSS, Radix primitives, Recharts/ECharts inline styles, and framer-motion transforms. |
| `img-src` | `'self' data: blob: https://avatars.githubusercontent.com https://github.com https://images.unsplash.com https://grainy-gradients.vercel.app` | Allows GitHub developer avatars, canvas/SVG image exports (`blob:`/`data:`), and landing visuals. |
| `font-src` | `'self' data:` | Self-hosted `next/font/google` (`Inter`, `JetBrains Mono`) and data URLs. |
| `connect-src` | `'self' https://api.github.com https://github.com https://*.supabase.co wss://*.supabase.co` + configured `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` / `NEXT_PUBLIC_SUPABASE_URL` | Allows GitHub API, Supabase auth/realtime WebSockets, and CodePulse backend API/Socket.IO origins. |
| `worker-src` / `child-src` | `'self' blob:` | Supports canvas/WebGL/editor web workers. |
| `frame-src` | `'self'` | Allows same-origin sandboxed frames (`srcDoc`). |
| `frame-ancestors` | `'none'` | Prevents clickjacking embeds in external iframes. |
| `X-Frame-Options` | `DENY` | Legacy clickjacking defense paired with `frame-ancestors 'none'`. |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing on user-controlled assets. |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Avoids leaking full URL paths/query tokens across origins. |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), browsing-topics=()` | Disables sensitive browser APIs unless explicitly required. |
| `Cross-Origin-Opener-Policy` | `same-origin` | Isolates the browsing context group against Spectre/opener leaks. |

## Verification Command

```bash
npm test -- src/lib/security/headers.test.ts src/lib/supabase/middleware.test.ts
```
