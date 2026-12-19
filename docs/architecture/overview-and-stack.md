## 2. High-Level Architecture

The application follows a **Monorepo-style** structure with two independent services:

```mermaid
graph LR
    subgraph "Client (Browser)"
        A["Next.js Frontend<br/>Port 3000"]
    end

    subgraph "Server Layer"
        B["Next.js API Routes<br/>(Proxy + Cache)"]
        C["NestJS Backend<br/>Port 3001"]
    end

    subgraph "External"
        D["GitHub REST API<br/>api.github.com"]
        E["GitHub Contributions API<br/>github-contributions-api.deno.dev"]
    end

    subgraph "Data Layer"
        F["PostgreSQL<br/>(Supabase)"]
    end

    A -->|"fetch('/api/github/...')"| B
    A -->|"axios (apiClient)"| C
    B -->|"Server-Side fetch + Cache"| D
    B -->|"Streak Data"| E
    C -->|"Prisma ORM"| F
    C -->|"@octokit/rest"| D
```

| Layer | Technology | Port | Purpose |
|-------|-----------|------|---------|
| Frontend | Next.js 16.2.9 (React 19) | 3000 | UI, Routing, SSR |
| Proxy/Cache | Next.js API Routes | 3000 | GitHub API Proxy with Smart Caching |
| Backend | NestJS 11 | 3001 | Business Logic, Auth, Gamification |
| Database | PostgreSQL (via Supabase) | 5432 | Persistent Data Storage |
| ORM | Prisma 6.19 | — | Type-safe Database Access |

---

## 3. Technology Stack — Complete Breakdown

### 3.1 Frontend Dependencies

| Library | Version | What It Does |
|---------|---------|-------------|
| **next** | 16.2.9 | The React meta-framework. Handles routing, SSR, API routes, image optimization, code splitting. Uses App Router with `(dashboard)` route groups. |
| **react** / **react-dom** | 19.2.4 | The core UI library. Version 19 enables React Server Components, `use()` hook, and improved Suspense. |
| **tailwindcss** | 4.x | Utility-first CSS framework. All styling is done via Tailwind utility classes. |
| **@tailwindcss/postcss** | 4.x | PostCSS plugin that compiles Tailwind CSS at build time. |
| **tw-animate-css** | 1.4.0 | Provides pre-built CSS animation utilities for Tailwind (e.g., fade-in, slide-up). |
| **motion** (Framer Motion) | 12.42.2 | Powers all animations: page transitions, skeleton loading shimmers, hover effects, spring physics, staggered reveals. |
| **echarts** | 6.1.0 | The charting engine. Renders radar charts, contribution heatmaps, repository bubble charts, sparklines, and language distribution donuts. |
| **echarts-for-react** | 3.0.6 | React wrapper for ECharts. Provides the `<ReactECharts>` component used in all chart files. |
| **recharts** | 3.9.2 | Alternative charting library (used for simpler line/bar charts alongside ECharts). |
| **lucide-react** | 1.23.0 | Icon library. Every icon in the app (sidebar nav, stat cards, buttons) comes from Lucide. Provides 1,000+ SVG icons as React components. |
| **@tanstack/react-query** | 5.101.2 | Server state management. All backend API calls go through React Query hooks (`useQuery`, `useMutation`). Handles caching, refetching, loading states, and stale data. |
| **@tanstack/react-query-devtools** | 5.101.2 | Dev-only floating panel for inspecting React Query cache, active queries, and mutations. |
| **axios** | 1.18.1 | HTTP client for making requests to the NestJS backend (`apiClient`). Configured with interceptors for automatic JWT injection. |
| **sonner** | 2.0.7 | Toast notification library. Shows success/error/info toasts (bottom-right corner). Styled with glassmorphism. |
| **next-themes** | 0.4.6 | Theme management (dark/light mode toggle). Wraps the app in `<ThemeProvider>` and provides the `useTheme()` hook. |
| **shadcn** | 4.12.0 | UI component generator. Not a library itself — it copies beautiful, customizable components into `src/components/ui/`. |
| **class-variance-authority (CVA)** | 0.7.1 | Used by shadcn components to create variant-based CSS class mappings (e.g., button variants: primary, outline, ghost). |
| **clsx** | 2.1.1 | Utility for conditionally joining CSS class names. Used inside the `cn()` helper function. |
| **tailwind-merge** | 3.6.0 | Intelligently merges Tailwind classes, resolving conflicts (e.g., `p-2 p-4` → `p-4`). Used inside the `cn()` helper function. |
| **cmdk** | 1.1.1 | Command Palette (⌘K) component. Powers the global search/navigation overlay accessible from anywhere in the app. |
| **react-resizable-panels** | 4.12.0 | Provides resizable split-pane layouts. Used in dashboard views. |
| **react-hook-form** | 7.80.0 | Performant form library. Handles form state, validation, and submission without re-rendering the entire form. |
| **@hookform/resolvers** | 5.4.0 | Connects Zod validation schemas to React Hook Form. |
| **zod** | 4.4.3 | TypeScript-first schema validation library. Defines and validates data shapes for forms and API payloads. |
| **@base-ui/react** | 1.6.0 | Low-level UI primitives from the MUI team. Provides unstyled, accessible building blocks. |
| **three** | 0.185.1 | 3D rendering engine (Three.js). Powers the 3D animated hero section on the landing page. |
| **@react-three/fiber** | 9.6.1 | React renderer for Three.js. Lets you write Three.js scenes as JSX components. |
| **@react-three/drei** | 10.7.7 | Collection of useful helpers for React Three Fiber (camera controls, loaders, materials, text). |
| **gsap** | 3.15.0 | GreenSock Animation Platform. Used for high-performance scroll-based animations and complex timeline sequences on the landing page. |

### 3.2 Backend Dependencies

| Library | Version | What It Does |
|---------|---------|-------------|
| **@nestjs/common** | 11.0.1 | Core NestJS framework. Provides decorators (`@Controller`, `@Get`, `@Injectable`), dependency injection, and module system. |
| **@nestjs/core** | 11.0.1 | The NestJS runtime engine. |
| **@nestjs/platform-express** | 11.0.1 | HTTP adapter using Express.js under the hood. |
| **@nestjs/config** | 4.0.4 | Configuration management. Loads `.env` variables and makes them injectable via `ConfigService`. |
| **@nestjs/passport** | 11.0.5 | Authentication middleware integration. Wraps Passport.js strategies for NestJS. |
| **@nestjs/jwt** | 11.0.2 | JWT (JSON Web Token) utilities. Signs and verifies tokens for user authentication. |
| **@nestjs/swagger** | 11.4.5 | Auto-generates OpenAPI/Swagger documentation from decorators. Accessible at `/api/docs`. |
| **passport** | 0.7.0 | Authentication framework. Provides the strategy pattern for different auth methods. |
| **passport-jwt** | 4.0.1 | JWT authentication strategy for Passport. Validates Bearer tokens from request headers. |
| **@prisma/client** | 6.19.3 | Auto-generated, type-safe database client. Provides methods like `prisma.user.findUnique()`, `prisma.repository.findMany()`. |
| **@octokit/rest** | 22.0.1 | Official GitHub REST API client. Used by the SyncService to fetch user data, repos, and stats from GitHub. |
| **axios** | 1.18.1 | HTTP client (backup to Octokit for certain API calls). |
| **class-validator** | 0.15.1 | Decorator-based validation for DTOs. E.g., `@IsString()`, `@IsNotEmpty()` on request body properties. |
| **class-transformer** | 0.5.1 | Transforms plain objects to class instances and vice versa. Works with `class-validator`. |
| **pg** | 8.22.0 | PostgreSQL driver for Node.js. Used by Prisma internally to connect to the database. |
| **dotenv** | 17.4.2 | Loads environment variables from `.env` file into `process.env`. |
| **rxjs** | 7.8.1 | Reactive Extensions for JavaScript. Required by NestJS for observables in interceptors, guards, and pipes. |
| **reflect-metadata** | 0.2.2 | Polyfill for the Metadata Reflection API. Required by NestJS's decorator system. |

### 3.3 Dev Dependencies

| Tool | Purpose |
|------|---------|
| **TypeScript 5.x** | Static type checking for both frontend and backend. |
| **ESLint 9** | Code linting and style enforcement. |
| **Prettier 3.4** | Code formatting (backend). |
| **Jest 30** | Unit testing framework (backend). |
| **Supertest 7** | HTTP assertion testing (backend e2e tests). |
| **Prisma CLI 6.19** | Database migration and schema management tool. |
| **ts-node** | TypeScript execution engine for running scripts directly. |
| **cross-env** | Cross-platform environment variable setting for npm scripts. |

---

## 4. Frontend Deep Dive (Next.js)

### 4.1 App Router Structure

The frontend uses **Next.js App Router** with route groups:

```
src/app/
├── page.tsx                    → Landing Page (public, 3D hero + features)
├── layout.tsx                  → Root Layout (Inter font, metadata, Providers)
├── providers.tsx                → Client Providers (React Query, Theme, Toaster)
├── globals.css                  → Global styles + Tailwind imports
├── not-found.tsx                → Custom 404 page
├── favicon.ico                  → App icon
│
├── (auth)/                      → Auth Route Group (no sidebar)
│   ├── layout.tsx               → Minimal auth layout
│   ├── login/page.tsx           → Login page
│   └── signup/page.tsx          → Signup page
│
├── (dashboard)/                 → Dashboard Route Group (with sidebar)
│   ├── layout.tsx               → Dashboard layout (Sidebar + Topbar + CommandPalette)
│   ├── dashboard/page.tsx       → Main dashboard (stats overview)
│   ├── analytics/page.tsx       → Analytics page (charts, heatmaps)
│   ├── repositories/page.tsx    → Repository listing & details
│   ├── compare/page.tsx         → Developer Comparison (⚔️ the main feature you built)
│   ├── battles/page.tsx         → 1v1 Developer Battles
│   ├── leaderboard/page.tsx     → Global Rankings
│   ├── challenges/page.tsx      → Daily/Weekly Challenges
│   ├── achievements/page.tsx    → Achievements & Badges gallery
│   ├── profile/page.tsx         → User profile page
│   └── settings/page.tsx        → User settings
│
├── api/                         → Next.js API Routes (Server-Side)
│   └── github/
│       └── developer/
│           └── route.ts         → GitHub data proxy with Smart Caching
│
├── auth/                        → Auth utilities
│   └── callback/page.tsx        → GitHub OAuth callback handler
│
└── maintenance/                 → Maintenance mode page
```

### 4.2 Component Architecture

```
src/components/
├── animations/
│   ├── animated-counter.tsx     → Numbers that count up with spring physics
│   └── page-transition.tsx      → Fade + slide animation between pages
│
├── cards/
│   ├── achievement-card.tsx     → Achievement display with rarity glow
│   ├── challenge-card.tsx       → Challenge card with progress bar
│   ├── developer-rating-card.tsx → Rating tier display (Bronze → Grandmaster)
│   ├── leaderboard-preview.tsx  → Top developers mini-leaderboard
│   ├── stat-card.tsx            → Individual stat (commits, stars, etc.)
│   └── welcome-hero-banner.tsx  → Dashboard welcome banner with user greeting
│
├── charts/
│   ├── commit-activity-chart.tsx       → Weekly commit heatmap/bar chart
│   ├── contribution-heatmap.tsx        → GitHub-style green contribution grid
│   ├── github-wrapped-banner.tsx       → Annual "GitHub Wrapped" summary
│   ├── global-ranking-meter.tsx        → Circular gauge showing global rank
│   ├── language-distribution.tsx       → Donut chart of languages used
│   ├── radar-compare-chart.tsx         → Radar/Spider chart for developer comparison
│   ├── repo-sparkline.tsx              → Tiny inline sparkline for repo activity
│   ├── repository-bubble-chart.tsx     → Bubble chart showing repo sizes
│   └── repository-growth.tsx           → Line chart of repo growth over time
│
├── data-display/
│   └── activity-timeline.tsx    → Chronological activity feed
│
├── feedback/
│   └── states.tsx               → Empty states, loading states, error states
│
├── icons/
│   └── github.tsx               → Custom GitHub SVG icon component
│
├── layout/
│   ├── sidebar.tsx              → Main navigation sidebar (collapsible)
│   ├── topbar.tsx               → Top navigation bar (search, notifications, avatar)
│   └── command-palette.tsx      → ⌘K command palette for global search
│
├── modals/
│   └── repo-quick-view.tsx      → Repository detail modal/drawer
│
├── sections/
│   └── hero-3d.tsx              → Three.js 3D animated hero for landing page
│
├── theme-provider.tsx           → Dark/Light mode provider wrapper
│
└── ui/                          → 30 shadcn/ui base components
    ├── accordion.tsx
    ├── alert.tsx
    ├── avatar.tsx
    ├── badge.tsx
    ├── breadcrumb.tsx
    ├── button.tsx
    ├── card.tsx
    ├── command.tsx
    ├── dialog.tsx
    ├── dropdown-menu.tsx
    ├── input.tsx
    ├── input-group.tsx
    ├── popover.tsx
    ├── progress.tsx
    ├── resizable.tsx
    ├── scroll-area.tsx
    ├── select.tsx
    ├── separator.tsx
    ├── sheet.tsx
    ├── sidebar.tsx
    ├── skeleton.tsx
    ├── slider.tsx
    ├── sonner.tsx
    ├── switch.tsx
    ├── table.tsx
    ├── tabs.tsx
    ├── textarea.tsx
    ├── toggle.tsx
    ├── toggle-group.tsx
    └── tooltip.tsx
```

### 4.3 Hooks

```
src/hooks/
├── use-mobile.ts                → Detects mobile viewport (responsive sidebar)
└── api/
    ├── use-auth.ts              → useCurrentUser(), useLogin(), useLogout()
    ├── use-battles.ts           → useBattles(), useCreateBattle()
    ├── use-challenges.ts        → useChallenges(), useJoinChallenge()
    ├── use-leaderboard.ts       → useLeaderboard() with pagination
    └── use-users.ts             → useUserProfile(), useSearchUsers()
```

### 4.4 Utility Files

| File | Purpose |
|------|---------|
| [api-client.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/src/lib/api-client.ts) | Axios instance configured with base URL (`localhost:3001/api/v1`), auto JWT injection from localStorage, and standardized response types. |
| [constants.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/src/lib/constants.ts) | App-wide constants: language colors (32 languages), tier colors (7 tiers), difficulty colors, rarity colors, navigation items, and the shared ECharts theme. |
| [utils.ts](file:///c:/Users/ghosh/OneDrive/Desktop/githubabhi/src/lib/utils.ts) | Helper functions including `cn()` (class name merger using clsx + tailwind-merge). |

---

