## 11. Complete Folder Structure

```
CodePulse/
├── .env.local                          # Frontend env vars (GITHUB_TOKEN)
├── .gitignore
├── package.json                        # Frontend dependencies
├── next.config.ts                      # Next.js configuration
├── tsconfig.json                       # TypeScript config
├── postcss.config.mjs                  # PostCSS + Tailwind config
├── eslint.config.mjs                   # ESLint config
├── components.json                     # shadcn/ui configuration
│
├── public/                             # Static assets
│
├── src/
│   ├── app/                            # Next.js App Router (Pages)
│   │   ├── page.tsx                    # Landing page (3D hero, features)
│   │   ├── layout.tsx                  # Root layout (fonts, metadata)
│   │   ├── providers.tsx               # React Query + Theme + Toaster
│   │   ├── globals.css                 # Tailwind + custom CSS
│   │   ├── not-found.tsx               # 404 page
│   │   ├── (auth)/                     # Auth pages (no sidebar)
│   │   ├── (dashboard)/               # All dashboard pages (with sidebar)
│   │   ├── api/github/developer/       # Server-side GitHub proxy
│   │   ├── auth/callback/              # OAuth callback
│   │   └── maintenance/                # Maintenance mode
│   │
│   ├── components/                     # Reusable React components
│   │   ├── animations/                 # Page transitions, animated counters
│   │   ├── cards/                      # Stat cards, achievement cards
│   │   ├── charts/                     # ECharts: radar, heatmap, bubble, etc.
│   │   ├── data-display/              # Activity timeline
│   │   ├── feedback/                   # Loading/empty/error states
│   │   ├── icons/                      # Custom SVG icons
│   │   ├── layout/                     # Sidebar, Topbar, Command Palette
│   │   ├── modals/                     # Repo quick-view modal
│   │   ├── sections/                   # Landing page 3D hero
│   │   └── ui/                         # 30 shadcn/ui base components
│   │
│   ├── hooks/                          # Custom React hooks
│   │   ├── use-mobile.ts              # Mobile detection
│   │   └── api/                        # API hooks (React Query)
│   │
│   ├── lib/                            # Shared utilities
│   │   ├── api-client.ts              # Axios instance (NestJS connection)
│   │   ├── constants.ts               # Colors, nav items, chart theme
│   │   ├── utils.ts                   # cn() helper, formatters
│   │   └── mock-data/                 # Sample data for development
│   │
│   └── types/                          # Global TypeScript type definitions
│
└── backend/                            # NestJS Backend (separate app)
    ├── .env                            # Backend env vars (DB, JWT, GitHub)
    ├── package.json                    # Backend dependencies
    ├── docker-compose.yml              # PostgreSQL + Redis + Mailpit containers
    ├── nest-cli.json                   # NestJS CLI config
    ├── tsconfig.json                   # Backend TypeScript config
    │
    ├── prisma/
    │   └── schema.prisma               # Database schema (14 tables, 8 enums)
    │
    ├── src/
    │   ├── main.ts                     # App bootstrap (CORS, Swagger, Validation)
    │   ├── app.module.ts               # Root module (imports all 18 modules)
    │   ├── app.controller.ts           # Health check endpoint
    │   ├── app.service.ts              # App service
    │   ├── common/                     # Shared interceptors, guards, pipes
    │   ├── prisma/                     # PrismaService (injectable DB client)
    │   └── modules/                    # 18 feature modules (see Section 5.2)
    │
    ├── test/                           # E2E test configuration
    ├── init.sql                        # Database initialization SQL
    └── dist/                           # Compiled JavaScript output
```

---

## 12. Feature Breakdown

### 12.1 Landing Page (`/`)
- **3D Animated Hero** using Three.js + React Three Fiber + Drei
- Scroll-based animations using GSAP
- Feature showcase cards with gradient backgrounds
- "Login with GitHub" CTA button

### 12.2 Dashboard (`/dashboard`)
- Welcome hero banner with personalized greeting
- Stat cards: commits, PRs, issues, stars, followers, streak
- Developer Rating card with tier badge (Bronze → Grandmaster)
- Contribution heatmap (GitHub-style green grid)
- Commit activity chart (weekly bar chart)
- Language distribution donut chart
- Leaderboard preview (top 5 developers)
- Repository sparklines

### 12.3 Compare Page (`/compare`) — ⚔️ The Main Feature
- Dual search input for any two GitHub usernames
- Server-side data fetching via `/api/github/developer`
- Smart caching (1-hour TTL + manual refresh)
- User token + Master token support
- **ProfileCard:** Avatar, name, bio, location, join date, dev score bar, 4 stats grid
- **Developer Persona:** Weekend Warrior / Consistent Coder / Open Source Hero (with icons)
- **Global Percentile Rank:** Top 0.1% → Top 50% (with colored badges)
- **Head-to-Head Stats Grid:** 10 metrics compared side-by-side (Commits, PRs, Issues, Stars, Followers, Streak, Peak Streak, Repos, Lines Added, Lines Deleted)
- **Animated Progress Bars:** Side-by-side comparison with winner highlighting
- **Code Volume Section:** Lines Added (green) vs Lines Deleted (red) with Net Impact
- **Developer Skills Radar:** 6-axis radar chart (Commits, PRs, Issues, Reviews, Stars, Streak)
- **Tech Stack Radar:** Dynamic radar chart showing framework/tool usage across repos
- **Coding Habit:** Night Owl 🌙 / Early Bird ☀️ / Evening Coder 🌅 / Afternoon Coder ☕ (detected from event timestamps)
- **Recent Comparisons:** Saved to localStorage for quick re-runs

### 12.4 Battles (`/battles`)
- Create 1v1 battles with any developer
- Score calculated from real GitHub stats
- Battle status: Pending → Active → Completed
- Winner announcement with animation

### 12.5 Leaderboard (`/leaderboard`)
- Global ranking by overall score
- Filter by: commits, stars, PRs, XP, streak
- Tier-based coloring (Bronze through Grandmaster)

### 12.6 Challenges (`/challenges`)
- Daily, Weekly, Monthly, and Seasonal challenges
- Progress tracking with animated progress bars
- XP rewards on completion
- Difficulty levels: Easy → Legendary

### 12.7 Achievements (`/achievements`)
- 100+ unlockable achievements
- Rarity tiers: Common, Rare, Epic, Legendary
- Progress tracking per achievement
- XP bonus on unlock

### 12.8 Profile (`/profile`)
- Personal GitHub data display
- Repository listing with sparklines
- Activity timeline
- Language breakdown
- Social links

---

## 13. Data Flow Diagrams

### 13.1 Compare Page Data Flow

```mermaid
sequenceDiagram
    participant User as User (Browser)
    participant CP as Compare Page
    participant API as /api/github/developer
    participant Cache as Next.js Data Cache
    participant GH as GitHub API
    participant Contrib as Contributions API

    User->>CP: Enter "user1" vs "user2" → Click Compare
    CP->>API: GET /api/github/developer?username=user1
    CP->>API: GET /api/github/developer?username=user2

    API->>Cache: Check cache for "github-user1"
    alt Cache Hit (< 1 hour old)
        Cache-->>API: Cached DevData
    else Cache Miss
        API->>GH: GET /users/user1
        API->>GH: GET /users/user1/repos
        API->>GH: GET /search/issues?q=type:pr+author:user1
        API->>GH: GET /search/commits?q=author:user1
        API->>GH: GET /users/user1/events/public
        API->>Contrib: GET /user1.json (streak data)
        GH-->>API: Raw data
        Contrib-->>API: Contribution data
        API->>API: Process → Score, Persona, Rank, Habit, TechStack
        API->>Cache: Store with tag "github-user1" (TTL: 1hr)
    end

    API-->>CP: DevData JSON (user1)
    API-->>CP: DevData JSON (user2)
    CP->>CP: Render ProfileCards, Radar Charts, Stats Grid
    CP-->>User: Beautiful comparison UI
```

### 13.2 Refresh (Cache Invalidation) Flow

```mermaid
sequenceDiagram
    participant User as User
    participant CP as Compare Page
    participant API as /api/github/developer
    participant Cache as Next.js Cache

    User->>CP: Click Refresh 🔄 Button
    CP->>API: GET /api/github/developer?username=user1&force=true
    API->>Cache: revalidateTag("github-user1") → DELETE old cache
    API->>API: Fetch fresh data from GitHub
    API->>Cache: Store NEW data with tag "github-user1"
    API-->>CP: Fresh DevData JSON
    CP-->>User: Updated stats displayed
```

---

## 14. Environment Variables

### 14.1 Frontend (`.env.local`)

| Variable | Example | Purpose |
|----------|---------|---------|
| `GITHUB_TOKEN` | `ghp_xxxxxxxxxxxx` | Server-side GitHub API token for the proxy route. Increases rate limit from 60 to 5,000/hour. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | NestJS backend URL for the Axios client. |
| `NEXT_PUBLIC_GITHUB_CLIENT_ID` | GitHub OAuth App Client ID | Enables the GitHub sign-in button. |

### 14.2 Backend (`backend/.env`)

| Variable | Example | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | `postgresql://user:pass@host:5432/db` | PostgreSQL connection string (Prisma). |
| `DIRECT_URL` | `postgresql://user:pass@host:5432/db` | Direct DB connection (bypasses connection pooler). |
| `GITHUB_CLIENT_ID` | `Iv1.xxxxxxxxxx` | GitHub OAuth App Client ID. |
| `GITHUB_CLIENT_SECRET` | `xxxxxxxxxxxx` | GitHub OAuth App Client Secret. |
| `GITHUB_CALLBACK_URL` | `http://localhost:3000/auth/callback` | OAuth redirect URI. |
| `JWT_SECRET` | `your-secret-key` | Secret key for signing JWT tokens. |
| `PORT` | `3001` | Backend server port. |
| `APP_URL` | `http://localhost:3000` | Public frontend URL used to construct password-reset links. |
| `SMTP_HOST`, `SMTP_PORT` | `localhost`, `1025` | SMTP server used for password-reset emails. Defaults to local Mailpit. |
| `SMTP_USER`, `SMTP_PASSWORD` | optional | SMTP authentication when required by the provider. |
| `SMTP_SECURE` | `false` | Enables TLS for SMTP when set to `true`. |
| `MAIL_FROM` | `DevBattle <noreply@example.com>` | Sender address for reset emails. |

Mailpit captures messages locally; it does **not** deliver them to Gmail or Outlook. To deliver real email, replace the local SMTP values in `backend/.env` with a provider account:

**Gmail** (requires 2-Step Verification and a Google App Password; do not use your normal Google password):
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-sending-address@gmail.com
SMTP_PASSWORD=your-google-app-password
MAIL_FROM=DevBattle <your-sending-address@gmail.com>
```

**Outlook.com / Microsoft 365**:
```env
SMTP_HOST=smtp-mail.outlook.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-sending-address@outlook.com
SMTP_PASSWORD=your-mailbox-password-or-provider-app-password
MAIL_FROM=DevBattle <your-sending-address@outlook.com>
```

After changing `backend/.env`, restart the backend. `APP_URL` must be a URL recipients can open; `http://localhost:3000` only works for your own machine during local testing. For local testing, keep the Mailpit values and read messages at `http://localhost:8025`. Never commit SMTP credentials.

---

## 15. Deployment Architecture

### 15.1 Frontend Deployment (Vercel)

| Aspect | Detail |
|--------|--------|
| **Platform** | Vercel (automatic from GitHub pushes) |
| **Build Command** | `next build` |
| **Framework** | Next.js 16.2.9 (auto-detected by Vercel) |
| **Edge Runtime** | API routes run on Vercel's serverless functions |
| **Cache** | Next.js Data Cache persisted across deployments |
| **CDN** | Vercel's global Edge Network for static assets |

### 15.2 Backend Deployment

| Aspect | Detail |
|--------|--------|
| **Framework** | NestJS (Node.js) |
| **Database** | Supabase PostgreSQL (cloud-hosted) |
| **ORM** | Prisma (auto-generates migrations) |
| **Docker** | `docker-compose.yml` available for local PostgreSQL + Redis |

### 15.3 Infrastructure Diagram

```mermaid
graph TB
    subgraph "Vercel (Frontend)"
        A["Next.js App<br/>SSR + API Routes"]
    end

    subgraph "Cloud (Backend)"
        B["NestJS API<br/>REST + Swagger"]
    end

    subgraph "Supabase"
        C["PostgreSQL<br/>14 Tables"]
    end

    subgraph "External APIs"
        D["GitHub API"]
        E["Contributions API"]
    end

    Users -->|"HTTPS"| A
    A -->|"Axios"| B
    A -->|"Server fetch + Cache"| D
    A -->|"Streak Data"| E
    B -->|"Prisma"| C
    B -->|"Octokit"| D
```

---

