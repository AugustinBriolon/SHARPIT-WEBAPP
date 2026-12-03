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

## Amendment (2026-12-02): review after the first real connection

Measured on the founder's account through claude.ai and against production:

- **Auth holds.** No token → 401 with the resource-metadata challenge; a forged RS256 token →
  401 `invalid_token`; an unsigned `alg:none` token is stopped by Vercel's firewall (403) before
  the app; a 5 MB body → 413. Another athlete's activity id answers `found: false`.
- **Training load drops its TSS sums.** 31 of 259 activities of the last 180 days are
  Strava-only. A daily or weekly TSS is a direct sum that carries their figures to the
  assistant, which ADR-126 (amended 2026-11-29) forbids in prompts. `get_training_load` now
  gives CTL, ATL and TSB only — the smoothed metrics the coach already reads; per-workout load
  stays in `list_activities`, Strava-only sessions left out.
- **`missingBloodMarkers` is dropped** from the biological age: the connector never reads blood,
  so « all nine missing » was false and made the assistant ask for a test the athlete has.
- **`list_activities` refuses an inverted range**, as `get_training_plan` does: an empty list read
  as « no workouts ».
- **Still open before opening the connector to other athletes:** the athlete cannot see or
  revoke a connected assistant inside SharpIt (only by removing it in the assistant; the refresh
  token from `offline_access` stays valid at Clerk); the Garmin licence text is not in the
  repository, so its AI clause is unchecked.

## Amendment (2026-12-02): connected assistants and revocation

Closes the first open point above. Clerk has no API listing a user's OAuth grants, so SharpIt
keeps its own list.

- **Recorded on use.** Each tool call upserts a `ConnectedAssistant` row (athlete, OAuth client
  id): the name comes from Clerk's OAuth application for that client id, else the Client ID
  Metadata Document's `client_name` (https only, 2 s, no redirect), else the client's host —
  looked up once, when the row is created. `lastUsedAt` and the token move only when the token
  changed or after 5 minutes, so most calls read one row and write nothing. A failed write is
  logged by error name and never fails the call.
- **The latest access token is kept, sealed** with `secret-box`, and only to revoke: Clerk's
  `oauthApplications.revokeToken` needs the application id (found with `list({ nameQuery:
clientId })`) and a token of the grant, and revokes both the access and the refresh token.
  The token is never exported, never logged; account deletion drops the rows with the provider
  credentials, and the purge deletes the Clerk identity.
- **`GET /api/v1/connected-assistants`** lists `{ id, name, clientHost, firstUsedAt, lastUsedAt }`;
  **`DELETE /api/v1/connected-assistants/{id}`** answers 204 once Clerk revoked, 404 for a row
  that is not the athlete's, 502 `revoke_failed` when Clerk refused or has no application for the
  client. On 502 the row stays and the athlete is told to remove the connector in the assistant
  too: SharpIt never says access is cut when it is not. The web shows them in Compte →
  Confidentialité et données.
- **After a revocation the row is kept, marked `revokedAt`, token wiped**, and the MCP refuses
  the very token id it revoked: a JWT access token keeps verifying until it expires. Any other
  token is a new consent (the old grant's refresh token is dead), which clears `revokedAt`. A
  refreshed token of a grant Clerk did not really revoke would look the same — tokens alone
  cannot tell a refresh from a new grant — so the guard only covers the revoked token's life.

**Unverified offline:** whether a CIMD client such as claude.ai has an OAuth application record
`list` finds (if not, every revoke answers 502); whether `revokeToken` accepts an access token
that already expired; whether it accepts a JWT access token or only opaque ones. Check: connect
Claude, call one tool, revoke in Compte, then ask Claude again — it must need a new consent.
Repeat after leaving the connector idle past the access token's lifetime.

**Trade-off:** storing a live bearer token is a new secret at rest, accepted because without it
SharpIt cannot cut a grant at all; it is sealed like provider credentials and replaced as it
rotates.

## Amendment (2026-12-03): revocation is enforced by SharpIt

**What failed.** The owner's first real revoke of Claude answered 502 `revoke_failed`: Claude
registers through a Client ID Metadata Document (`https://claude.ai/oauth/mcp-oauth-client-metadata`),
and Clerk keeps no OAuth application for such a client, so `oauthApplications.list` found nothing
and SharpIt had no Clerk call to make. The row stayed, access stayed.

**Why Clerk alone cannot be trusted here.** For a CIMD client the only Clerk call left is the
RFC 7009 revocation endpoint (`<Frontend API>/oauth/token/revoke`, public client, `client_id` and
no secret). RFC 7009 answers 200 for an unknown or expired token too, so a 200 does not prove the
grant and its refresh token are dead. And tokens alone cannot tell a refreshed token of the old
grant from a new grant, which made the previous « another token = new consent » rule a hole.
The MCP tokens are audience-bound to `/mcp`, so refusing them there is a complete revocation of
access to SharpIt data, whatever Clerk does.

**Decision.**

- **Revoke = best effort at Clerk + authoritative local block.** `DELETE
/api/v1/connected-assistants/{id}` tries `revokeToken` through the OAuth application when one
  exists, else POSTs the sealed latest access token to the revocation endpoint (origin from the
  publishable key, as the CSP does; 3 s timeout). The outcome is logged by status or error name,
  never the token. Whatever Clerk answered, the row gets `revokedAt` and loses its token, and the
  answer is 204. 502 `revoke_failed` now means only that this write failed.
- **The MCP refuses every call of a revoked client** for that athlete, whatever the token, with
  « Access to SharpIt was removed. Remove and add the SharpIt connector again in your assistant to
  reconnect. », and never reactivates the row on its own.
- **Consent marker.** `ConnectedAssistant.consentedAt` (migration
  `20261203120000_connected_assistant_consent`). The web's `/oauth-consent` page — reachable only
  signed in, and only the OAuth flow sends anyone there — POSTs the URL's `client_id` to
  `POST /api/v1/connected-assistants/consent` (Bearer; a CIMD https URL or a plain id, ≤ 512
  chars), which upserts the athlete's row with `consentedAt = now`. A row whose `consentedAt` is
  later than `revokedAt` serves calls again and clears `revokedAt` on the next call, so it shows
  in the list again. A row created by the consent page alone has no token and stays out of the
  list until its first call names it.

**Limit.** Opening the consent page and then cancelling still stamps `consentedAt`: if Clerk did
not really kill the old grant, its refreshed token gets back in. Only the athlete can cause this,
on their own account, and the next revoke closes it again.
