# SHARPIT — Athlete Operating System

Performance operating system for endurance athletes — training load management, recovery intelligence, fatigue detection, and adaptation tracking.

## Scope and responsibilities

**What this application does:**

- Tracks training activities (run, bike, swim, strength) with load and performance metrics
- Monitors health, recovery, and sleep via Garmin (Connect Developer Program OAuth and push, [ADR-105](./docs/adr/ADR-105-garmin-connects-through-the-developer-program-oauth-and-push.md)), Apple Health, Strava and Withings — one session per workout, the primary source per data class leading and the others filling gaps
- Computes four scientific intelligence states via a Digital Twin: Recovery, Fatigue, Adaptation, and cross-model Reasoning
- Provides AI-powered coaching recommendations via the Claude API
- Manages training planning, periodization, and race goal tracking
- Serves the same twin at two reading densities — Essential hides the technical metric layer, Expert exposes it ([ADR-023](./docs/adr/ADR-023-reading-density-expert-mode.md))

**What this application does not do:**

- Replace medical advice or clinical health assessment
- Provide real-time device data streaming (syncs are batch-based)
- Compute power curve or VO2max from device data (future capability)

**Main dependencies:**

- **Neon / PostgreSQL** — persistent storage for activities, health, and Digital Twin state
- **Garmin Connect Developer Program** — OAuth2 PKCE; activities and health pushed to `/api/garmin/push`
- **Strava API** — activity sync
- **Anthropic Claude API** — AI coach reasoning and recommendations

## Repository layout

The repository is a Yarn workspaces + Turborepo monorepo ([ADR-048](docs/adr/ADR-048-web-repository-becomes-a-monorepo.md)).
The web UI lives in `apps/web` (pages only, no database: it reads and writes through `api.` with a Clerk Bearer); `apps/api` serves every route handler and owns the database; the server code lives in `packages/server` (`@sharpit/server/lib/…`, formerly `@/lib/…`). `src/lib/…` paths below are relative to `packages/server`, other `src/…` paths to `apps/web`. Root commands
(`yarn dev` starts both apps, `yarn build`, `yarn test`, `yarn typecheck`, `yarn lint`) run through Turbo; app-only
scripts run with `yarn web <script>` or `yarn api <script>` (database scripts: `yarn api db:…`). Repository documentation (`docs/`, `knowledge/`) stays at the root.

```
apps/web/                web.sharpit.app: the UI — Next.js pages only, no database (src/, scripts/, e2e/, public/)
apps/hub/                sharpit.app: AASA, the OAuth handoffs (/connect/*), /privacy, /terms (content/legal/), the landing at /; /api/* → api.; everything else → web. (ADR-051)
apps/api/                api.sharpit.app: every route handler — /api/v1, the web's /api routes, crons, migrations, db scripts (port 3001)
packages/core/           Pure domain: observation, features, inference, digital twin, decision… (@sharpit/core)
packages/shared/         Framework-free helpers shared by every workspace (@sharpit/shared)
packages/ui/             What both UIs render: design system CSS, fonts, button, auth shell, providers, api. clients (@sharpit/ui)
packages/app/            What the web may import: pure modules, view models, api. payload types, Clerk identity helpers (@sharpit/app) — never the server or the database (ADR-050)
packages/db/             Prisma schema, migrations and client (@sharpit/db/client), with the athlete-scope guard (ADR-116)
packages/server/         Server application code (api. only): queries, integrations, engines, handlers (@sharpit/server)
packages/eslint-config/  The lint rules every workspace extends
docs/                    ADRs, architecture, product and design documentation
knowledge/               Domain and science notes
```

`@sharpit/core` imports nothing from the app — no Prisma client, React or Next (only Prisma's enum
types). The view models (`src/presentation`), provider adapters (`src/adapters`) and the Today
athlete state (`src/athlete-state`) stay in the app: they depend on app modules. Domain packages are
TypeScript sources compiled by the app (`transpilePackages`). Run a package's scripts with
`yarn core <script>` (for example `yarn core benchmark`).

## Architecture

SHARPIT is a Next.js application with a layered intelligence system:

```
Sync Layer        Garmin / Strava / Renpho / Sleep — batch ingestion
      │
Observation       Raw data normalization and validation (packages/core/src/observation/)
      │
Feature Engine    Structured feature extraction per training day (packages/core/src/features/)
      │
Intelligence      Scientific inference models (packages/core/src/inference/)
  ├── Recovery v1    readiness · sleep · HRV · accumulation
  ├── Fatigue v1     load · neuromuscular · metabolic · cumulative · psychological
  ├── Adaptation v1  load progression · neuromuscular efficiency · autonomic · recovery quality
  ├── Energy Bank v1 SharpIt-native day battery (readiness · debt · strain · stress) — ADR-079
  ├── Target strain  daily low–high band from readiness + 14d load baseline — ADR-079
  └── Reasoning v1   cross-model synthesis — OverallVerdict, conflicts, opportunities (reads Digital Twin)
      │
Digital Twin      Persistent athlete state — updated after each inference (packages/core/src/digital-twin/)
      │
Decision Layer    AI coach context + training recommendations (packages/server/src/lib/coach/context/)
```

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) (code conventions) and [`docs/domain/DOMAIN.md`](./docs/domain/DOMAIN.md) (domain concepts and pipeline).
Model specs: [`docs/models/README.md`](./docs/models/README.md). ADRs: [`docs/adr/`](./docs/adr/).

## Documentation — start here

Read these **six documents** in order (~4–6 hours):

| #   | Document                                                             | Purpose                                    |
| --- | -------------------------------------------------------------------- | ------------------------------------------ |
| 0   | This README                                                          | Setup and orientation                      |
| 1   | [`docs/product/PRODUCT.md`](./docs/product/PRODUCT.md)               | Constitution, execution, athlete journey   |
| 2   | [`ARCHITECTURE.md`](./ARCHITECTURE.md)                               | Code structure and conventions             |
| 3   | [`docs/domain/DOMAIN.md`](./docs/domain/DOMAIN.md)                   | Domain concepts, Digital Twin, system flow |
| 4   | [`docs/models/README.md`](./docs/models/README.md)                   | Inference model index                      |
| 5   | [`docs/design/DESIGN_LANGUAGE.md`](./docs/design/DESIGN_LANGUAGE.md) | Visual and interaction law                 |

**Supporting:** [`knowledge/README.md`](./knowledge/README.md) · [`docs/README.md`](./docs/README.md) · [`docs/engineering/`](./docs/engineering/) · [`docs/audits/`](./docs/audits/) · [`docs/archive/`](./docs/archive/)

Moved documents leave a redirect stub at their old path.

## Getting Started

### Prerequisites

- Node.js >= 20
- Yarn >= 4
- PostgreSQL >= 16 or a [Neon](https://neon.tech) serverless database

### Database setup

```bash
# Option A — Neon (recommended)
# Create a project at neon.tech, copy the connection string to DATABASE_URL in .env

# Option B — Docker
yarn api db:up

# Option C — Local PostgreSQL (macOS)
brew install postgresql@16
brew services start postgresql@16
createuser sharpit --createdb 2>/dev/null; \
  psql postgres -c "ALTER ROLE sharpit WITH LOGIN PASSWORD 'sharpit';" && \
  createdb sharpit -O sharpit
```

### Installation

```bash
cp apps/web/.env.example apps/web/.env   # fill in required values (see Environment variables below)
yarn install
yarn api db:migrate        # run all migrations
yarn api db:seed           # optional demo data
yarn dev
```

Open [http://localhost:3000](http://localhost:3000).

> Dev servers and the docker Postgres listen on loopback only (`localhost`): with `DEV_BYPASS_CLERK` a dev
> server answers anyone as the local athlete. To test from a phone on the LAN, run
> `yarn web dev:lan` and `yarn api dev:lan` explicitly, and never with the bypass on.

> After any Prisma schema modification, restart `yarn dev` to reload the generated client.

### Environment variables

| Variable                            | Description                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                      | PostgreSQL or Neon connection string                                                                  |
| `STRAVA_CLIENT_ID`                  | Strava API client ID                                                                                  |
| `STRAVA_CLIENT_SECRET`              | Strava API client secret                                                                              |
| `STRAVA_REDIRECT_URI`               | `http://localhost:3000/api/strava/callback`                                                           |
| `GARMIN_CLIENT_ID`                  | Garmin Connect Developer Program OAuth client id                                                      |
| `GARMIN_CLIENT_SECRET`              | Garmin OAuth client secret (server only: token exchange and refresh)                                  |
| `GARMIN_PUSH_SECRET`                | Secret Garmin's push URLs end with (`/api/garmin/push/<secret>`)                                      |
| `ANTHROPIC_API_KEY`                 | Claude API key for AI coaching                                                                        |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk authentication public key                                                                       |
| `CLERK_SECRET_KEY`                  | Clerk authentication secret key                                                                       |
| `DEV_BYPASS_CLERK`                  | Dev only: set `true` to skip Clerk when the corporate proxy blocks `*.clerk.accounts.dev` (see below) |
| `UPSTASH_REDIS_REST_URL`            | Upstash Redis REST URL. Coach/sync/AI routes **fail closed** if unset; `apiGeneral` still fails open  |
| `UPSTASH_REDIS_REST_TOKEN`          | Upstash Redis REST token, paired with the URL above                                                   |
| `CRON_SECRET`                       | Bearer secret for `/api/cron/*` (incl. `/api/cron/smoke`). Rejects all cron calls if unset            |
| `SECRET_ENCRYPTION_KEY`             | Required in production to encrypt provider credentials (`src/lib/secret-box.ts`)                      |
| `ADMIN_EMAILS`                      | Comma-separated emails allowed on `/admin` and `/api/dev/*`                                           |

Ops smoke (no secret values leaked):

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/smoke
```

#### Corporate proxy / Wi‑Fi entreprise

Clerk needs outbound HTTPS from **your browser** and from **Node** (`yarn dev`) to `*.clerk.accounts.dev` and `clerk.com`. A corporate proxy often blocks or MITM’s these calls: you stay on `/sign-in?redirect_url=…` in a loop.

1. **Confirm** — DevTools → Network: failed requests to `clerk` / `accounts.dev` after login.
2. **Proxy for Node** (replace with your corporate proxy URL):

   ```bash
   export HTTPS_PROXY=http://proxy.corp:8080
   export HTTP_PROXY=http://proxy.corp:8080
   export NO_PROXY=localhost,127.0.0.1
   yarn dev
   ```

3. **SSL inspection** — if IT provides a root CA: `export NODE_EXTRA_CA_CERTS=/path/to/corp-ca.pem`
4. **Local dev only** — add `DEV_BYPASS_CLERK=true` and `NEXT_PUBLIC_DEV_BYPASS_CLERK=true` to both
   `apps/web/.env` and `apps/api/.env`, restart `yarn dev`, open `http://localhost:3000/` (not
   production-safe). The web then sends no token and `api.` skips the Bearer and Clerk; requests act as
   the oldest non-demo `AthleteProfile` of the local database, so it needs one row.

## Tests

```bash
yarn test                   # all unit and integration tests
yarn web test:watch             # watch mode
yarn web test:e2e               # Playwright, production build — prefetched shells
yarn web test:e2e:dev           # Playwright, against a running `yarn dev` — structural specs

# Scientific benchmark suites (CI deployment gates)
yarn core benchmark              # run all model benchmarks, human-readable output
yarn core benchmark:json         # JSON output for CI parsing
yarn core benchmark:compare      # compare v1 vs v2 model versions
```

Scientific benchmarks gate intelligence model deployment. All four models (Recovery, Fatigue, Adaptation, Reasoning) must score **100/100 scientific regression score** and **1.0 safety score** to pass.

The e2e suite has two modes ([ADR-010](docs/adr/ADR-010-cache-components-and-instant-navigation.md)).
`yarn web test:e2e` builds and starts the app, because anything asserting what a navigation shows _before_
the server answers needs a prefetched shell, and `next dev` disables prefetching. It covers the routes
reachable without a session.

`yarn web test:e2e:dev` runs the structural specs against a `yarn dev` you already have up, where
`DEV_BYPASS_CLERK` stands in for a session — so the athlete's routes are covered with no credential to
record and nothing that can expire.

## Development

| Command                                                                   | Description                                                                                                                                                                                   |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yarn dev`                                                                | Start in watch mode (installs deps first)                                                                                                                                                     |
| `yarn build`                                                              | Production build                                                                                                                                                                              |
| `yarn lint`                                                               | ESLint                                                                                                                                                                                        |
| `yarn web lint:fix`                                                       | Auto-fix lint errors                                                                                                                                                                          |
| `yarn format`                                                             | Prettier write                                                                                                                                                                                |
| `yarn typecheck`                                                          | TypeScript check without emitting                                                                                                                                                             |
| `yarn api db:migrate`                                                     | Run Prisma migrations (dev)                                                                                                                                                                   |
| `yarn api db:push`                                                        | Sync schema without migration                                                                                                                                                                 |
| `yarn api db:studio`                                                      | Open Prisma Studio                                                                                                                                                                            |
| `yarn api db:seed`                                                        | Seed demo data                                                                                                                                                                                |
| `yarn api db:seed:worst [empty\|one]`                                     | Dev only, local DB only: the bypass athlete's worst-case data (or none, or one of each) to stress layouts                                                                                     |
| `yarn api db:backfill:body-composition-observations`                      | Backfill `BODY_COMPOSITION` observations from stored Withings/Renpho measurements                                                                                                             |
| `yarn api db:recompute:fuel-features`                                     | Recompute FUEL feature sets for days with nutrition data (after weight backfill)                                                                                                              |
| `yarn api db:unify:multisport [--athlete id\|--all] [--days n] [--apply]` | Merge split multisport recordings into one race and hide absorbed rows — dry-run unless `--apply` ([ADR-078](docs/adr/ADR-078-one-race-one-activity-multisport-unification-and-goal-link.md)) |
| `yarn web tokens:ios`                                                     | Regenerate the native client's Swift design tokens ([ADR-041](docs/adr/ADR-041-ios-design-tokens-generated-from-web.md))                                                                      |
| `yarn web tokens:ios:check`                                               | Fail if the committed Swift tokens are stale                                                                                                                                                  |
| `yarn api smoke:must-private [origin…]`                                   | Live smoke of the apex (`https://sharpit.app`): AASA and the OAuth handoff paths                                                                                                              |
| `yarn api smoke:api-host [origin]`                                        | Live check of the `api.` contract: 401/404 JSON, no cookie, no-store, CORS for `web.` only                                                                                                    |
| `yarn api bench:coach-models [--models a,b] [--limit n]`                  | Compare chat models on the coach's real prompt (latency, empty answers, answers side by side) — billed calls, local DB, report in `apps/api/.bench/`                                          |

## Modules

| Module          | Route                                                    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API v1**      | `/api/v1/today`                                          | Canonical read-only Today JSON for the native iOS client (Bearer Clerk JWT). Complementary web may keep `/api/presentation/*` until migration ([ADR-040](./docs/adr/ADR-040-ios-product-canonical-api-v1.md))                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Résumé**      | `/`                                                      | Daily Brief — verdict plate (what to do, why, limiting factor, confidence) via the Reasoning Engine and Digital Twin, then the day's actions, Plan vivant, and the overnight signal cards                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Drill-downs** | `/today/{sleep,recovery}`, `/plan/{charge,adaptation}`   | One page per Digital Twin dimension; the Effort drill-down (`/plan/charge`) carries the PMC chart (CTL, ATL, TSB). A shared day strip marks days with data and opens a calendar ([ADR-033](./docs/adr/ADR-033-drill-down-date-strip-and-data-availability.md))                                                                                                                                                                                                                                                                                                                                                                               |
| **Plan**        | `/plan`, `/plan/semaine`, `/plan/bilan`                  | The week read against the goal it serves — destination plate, week decision, and the thread of planned versus done. `Coacher mon objectif` (macro, fill, adjust) lives in the hub header menu                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Coach**       | `/coach`                                                 | Free conversation plus every contextual discuss deep link — session, activity, week, goal, record, physical constraint, journal analyses, a day's nutrition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Activité**    | `/activite`, `/activite/sejours`                         | Completed execution — activity history, multi-day trips, manual entry, and session detail with load and stream analysis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Moi**         | `/moi`, `/moi/{corps,objectifs,performance,calibration}` | The athlete model and the app. **Objectifs** is the Cap surface: primary goal, volume accumulated toward it, and whether the trajectory is closing. Performance carries records, power curve and thresholds                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Journal**     | `/journal`, `/journal/analyses`                          | Modular day log with opt-in trackables; analyses surface habit ↔ physiology associations once enough signal days exist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Nutrition**   | `/nutrition`                                             | Daily fuelling from SharpIt's own food log (search across own foods, generic Ciqual foods and Open Food Facts, barcode, a meal described in words, read dish by dish (ADR-141) and told as it is read (ADR-236), a named chain's item read on the chain's own page for the country it was eaten in (ADR-179); a MyFitnessPal export can be imported; a meal can be marked skipped on purpose, ADR-113), with weight-aware ratios; declared diet tag; a stored coach reading of each finished day (fuel vs load, product quality, diet, weight target) that opens a coach conversation on the day; macro trend (protein/carbs/fat, week/month/year) averaged per logged day |
| **Settings**    | `/settings/*`                                            | Reached from Moi (`/settings` redirects there). Strava, Garmin, Renpho, Google Calendar integrations; equipment; own foods (« Mes aliments »); coach memory; theme and reading density (Essential / Expert)                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Five of these are primary destinations in the floating tab bar — **Résumé · Plan · Coach · Activité · Moi**
(`src/lib/app-navigation.ts`). The hierarchy is defined in
[INFORMATION_ARCHITECTURE.md](./docs/design/INFORMATION_ARCHITECTURE.md) and decided in
[ADR-022](./docs/adr/ADR-022-temporal-product-navigation.md). The former `/training`, `/training/planning`
and `/progress` routes no longer exist — they were replaced by `/plan`, `/activite` and `/moi`.

## Integrations

### Strava

1. Create an app at [strava.com/settings/api](https://www.strava.com/settings/api) (Authorization Callback Domain: `localhost`).
2. Set `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REDIRECT_URI` in `.env`.
3. Go to **Settings → Strava → Connect**, then **Sync**.

### Garmin

Set `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` and `GARMIN_PUSH_SECRET` in `apps/api/.env`, configure `https://api.sharpit.app/api/garmin/push/<GARMIN_PUSH_SECRET>` for every summary type at apis.garmin.com/tools/endpoints, then connect via **Compte → Sources → Garmin**.

Garmin is the only integration SHARPIT **writes** to. A planned session can be sent to
Garmin Connect as a structured workout through the Training API V2, scheduled on the athlete
calendar, and picked up by the watch on its next sync — see [Watch workouts](#watch-workouts).

### Renpho

Connect via **Settings → Renpho**. Body composition observations are automatically ingested on sync.

## Watch workouts

Planned run, bike and swim sessions are sent to Garmin Connect as structured workouts, one tap
per session, for Pro athletes (`POST /api/garmin/workouts/from-planned-session`,
[ADR-106](./docs/adr/ADR-106-planned-sessions-reach-the-watch-through-the-training-api.md)). The
watch guides each step and alerts when the athlete leaves the prescribed band. A session already
sent is resent only on request (`replace`), which deletes the previous workout. Strength sessions
and bricks are not sent yet. The athlete must have granted `WORKOUT_IMPORT` when connecting
Garmin, and Starter allows 200 Training API calls per athlete a day.

**How targets are produced.** A session stores its steps with targets expressed _relative_ to
the athlete's references — percent of threshold speed, FTP or CSS — and they are resolved into
absolute numbers at push time, against the thresholds in force that day. A session planned
weeks ahead therefore leaves with current numbers, and one already on the watch is flagged
when a reference it depends on moves ([ADR-016](./docs/adr/ADR-016-endurance-prescription-relative-targets.md)).

**Around the steps.** Every endurance athlete who trains four times a week or more gets strength: one
session, two from seven a week outside the race's own work, none in the week of the race
([ADR-112](./docs/adr/ADR-112-every-endurance-plan-carries-two-strength-sessions.md)). Its sets follow
the season, its loads start from what the athlete last lifted, its exercises fit the gear they own and
alternate in pairs ([ADR-233](./docs/adr/ADR-233-strength-is-dosed-loaded-and-paired.md)). Each run, ride
and swim reads with a joint warm-up before and optional, targeted stretches after — the sport's
library dosed by the session's intensity and completed for the athlete's declared zones, or the
coach's own — shown in the app, never sent to the watch
([ADR-114](./docs/adr/ADR-114-endurance-sessions-carry-a-warm-up-and-stretches.md)). Before tempo,
threshold or VO2 work, strides are carved out of the warm-up step, so the watch shows them and the
session keeps its length; the athlete says whether each routine was done, shortened or skipped,
and the coach reads it beside the session's first block
([ADR-115](./docs/adr/ADR-115-warm-ups-are-dosed-by-the-session-and-stretches-are-targeted.md)).

**What carries a target.** Work steps do. Warm-up, recovery, rest and cool-down do not: they
are defined by being easy rather than by holding a number
([ADR-020](./docs/adr/ADR-020-readable-easy-bands.md)).

**Per sport:**

| Sport | Target              | Reference                  | Notes                                                                          |
| ----- | ------------------- | -------------------------- | ------------------------------------------------------------------------------ |
| Run   | Pace band (`/km`)   | `runThresholdPaceSecPerKm` | Falls back to heart rate when no threshold pace is set                         |
| Bike  | Power band (watts)  | `ftpW`                     | Explicit watts, never a Connect zone index                                     |
| Swim  | Pace band (`/100m`) | `swimCssSecPer100m`        | Stroke per step; pace sent as Garmin's secondary pace zone; no fallback metric |

Thresholds are set or estimated under **Moi → Performance** (`/moi/performance`). Swim CSS is estimated from
realised pool sessions ([ADR-021](./docs/adr/ADR-021-swim-css-from-session-pace.md)).

A session with no authored structure is still sent, as a single timed step derived from its
duration and intensity, and reported as derived rather than prescribed.

Changing a session's intensity — a morning « Augmenter / Alléger » or a manual edit — rewrites
what is done, not only the label: the steps take the new target (a recovery block becomes work),
strength sets and loads scale, and a title naming the old intensity names the new one
([ADR-149](./docs/adr/ADR-149-a-change-of-intensity-rewrites-the-session.md)).

## Related documentation

- [`docs/product/PRODUCT.md`](./docs/product/PRODUCT.md) — canonical product document
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — engineering handbook
- [`docs/domain/DOMAIN.md`](./docs/domain/DOMAIN.md) — domain concepts and Digital Twin
- [`docs/models/README.md`](./docs/models/README.md) — inference model index
- [`docs/adr/`](./docs/adr/) — Architecture Decision Records
- [`docs/design/DESIGN_LANGUAGE.md`](./docs/design/DESIGN_LANGUAGE.md) — design language
- [`docs/design/INFORMATION_ARCHITECTURE.md`](./docs/design/INFORMATION_ARCHITECTURE.md) — athlete-facing navigation and surface hierarchy
- [`docs/adr/ADR-016`](./docs/adr/ADR-016-endurance-prescription-relative-targets.md) · [`ADR-017`](./docs/adr/ADR-017-endurance-prescription-authoring.md) · [`ADR-020`](./docs/adr/ADR-020-readable-easy-bands.md) · [`ADR-021`](./docs/adr/ADR-021-swim-css-from-session-pace.md) · [`ADR-106`](./docs/adr/ADR-106-planned-sessions-reach-the-watch-through-the-training-api.md) — watch workouts
- [`knowledge/README.md`](./knowledge/README.md) — scientific reference corpus
- [`docs/archive/`](./docs/archive/) — superseded docs, sprint reports, design captures (not law)
- [`docs/audits/`](./docs/audits/) — point-in-time audits
