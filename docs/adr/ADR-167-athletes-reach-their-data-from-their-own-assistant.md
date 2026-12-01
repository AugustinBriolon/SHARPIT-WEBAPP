# ADR-167: Athletes reach their data from their own assistant through a read-only MCP connector

**Status:** Accepted (2026-12-01)
**Date:** 2026-12-01
**Author:** Augustin Briolon (with Claude Code)
**Supersedes:** N/A

---

## Context

Athletes already ask general assistants (Claude, ChatGPT…) about their training. Those
assistants accept remote MCP servers as "custom connectors": the athlete adds a URL, signs in,
and the assistant can call the server's tools. SharpIt holds the data such a question needs —
activities, plan, readiness, load, health — but only its own coach could read it, and the coach
is Pro-only (ADR-097).

## Decision

1. **`https://api.sharpit.app/mcp`** serves a Model Context Protocol server: stateless Streamable
   HTTP (`mcp-handler` 2), mounted in `apps/api` (`src/app/mcp/route.ts`), tools defined in
   `@sharpit/server/lib/mcp/athlete-data-tools`.
2. **Read-only.** Seven tools, each annotated `readOnlyHint`: `get_athlete_profile`,
   `list_activities` (≤ 50), `get_activity`, `get_training_plan` (≤ 42 days),
   `get_day_readiness`, `get_training_load` (≤ 180 days), `get_health_overview`. They reuse the
   app's readers (`getActivitiesList`, `getPlannedSessions` + `buildPlannedSessionSteps`, the PMC
   loaders, `projectV1HealthOverview`…) and return compact JSON with units in field names. None
   writes, none calls a model: `get_day_readiness` reads the persisted athlete snapshot and never
   builds one; the Clerk user maps to the athlete with `findActiveAthleteIdForClerkUser`, which
   neither provisions a profile nor cancels a pending deletion.
3. **Everything but blood tests.** No MCP module imports a blood test reader and none is on the
   ADR-128 boundary list (guarded by `athlete-data-tools.test.ts`). The health overview is loaded
   with `blood: false`: the biological age, still Pro only (ADR-045/166), is then estimated from
   fitness and resting heart rate alone.
4. **Strava-only activities stay out** (ADR-126): the answer goes to an AI model. Lists use
   `forAi`, a Strava-only activity reads as not found. Load and PMC figures still count every
   session, as ADR-126 allows for deterministic engines.
5. **Free for every signed-in athlete.** The connector runs no SharpIt AI and serves the
   athlete's own data, which ADR-097 keeps free. What is Pro in the app (biological age) stays
   gated by the functions reused.
6. **Auth: Clerk OAuth.** `withClerkMcpAuth` (`@clerk/mcp-tools` 1) verifies each OAuth access
   token — signature, expiry, `profile` scope and audience = `MCP_RESOURCE_URL` — with
   `discoverable: false`, so even listing tools needs a token. A missing or rejected token gets a
   401 whose `WWW-Authenticate` points at `/.well-known/oauth-protected-resource/mcp`
   (RFC 9728); `/.well-known/oauth-authorization-server` relays Clerk's metadata for older
   clients. Clients register through Client ID Metadata Documents or Dynamic Client
   Registration, enabled on the Clerk instance. `@clerk/nextjs` moves to 7.10 everywhere (the
   audience check needs ≥ 7.9.5).
7. **The `api.` proxy lets these three paths through untouched**: an OAuth access token is not a
   session token, and the route answers its own challenge. Each tool call goes through the same
   per-user rate limit as the API (`apiGeneral`, fail closed) and logs only the tool name, the
   outcome and the latency.
8. **Fail closed.** Without `MCP_RESOURCE_URL` the routes answer 503; nothing guesses an origin.

## Rationale

- Read-only keeps the blast radius of a leaked token to reading, and needs no confirmation flow:
  an assistant cannot move a session, log food or touch the plan.
- Blood results are sealed by design (ADR-128); the athlete's assistant is a new destination
  outside SharpIt's control, so they stay inside.
- The owner's principle: never gate the athlete's data. The connector costs SharpIt no model
  tokens — the athlete's assistant does the thinking on its own bill.

## Privacy

Data leaves SharpIt only when the athlete adds the connector, signs in, consents on Clerk's
screen and asks their assistant a question. It then falls under that assistant's policy. The
privacy page (FR and EN, section 8) says so in one sentence. Follow-up: check the Garmin
developer agreement and the "not used to train a model" promise of section 6 against data the
athlete sends to an assistant whose provider may train on it.

## Alternatives considered

- **Pro-only connector** — rejected: gates the athlete's own data (ADR-097) for a feature that
  costs SharpIt no AI.
- **Read-write tools** (log a session, move a workout) — deferred: needs confirmation UX and
  per-tool scopes.
- **API keys pasted by the athlete** — rejected: assistants expect OAuth for remote MCP, and a
  long-lived key is worse than a scoped, expiring token.

## Consequences

- One env var on the `api` Vercel project: `MCP_RESOURCE_URL=https://api.sharpit.app/mcp`.
- The Clerk Dashboard must register the MCP server (Agents → MCP servers) with that URL; it
  turns on audience claims and, with public clients allowed, CIMD.
- Time in zones per activity is not exposed: the session features are not tied to an activity
  id cheaply.
