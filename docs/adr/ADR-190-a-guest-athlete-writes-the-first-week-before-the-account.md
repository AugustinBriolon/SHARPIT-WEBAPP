# ADR-190: A guest athlete writes the first week before the account

**Status:** Accepted
**Date:** 2026-12-13
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-040 (versioned native API), ADR-097 (the coach is Pro), SHARPIT-APP `docs/adr/0061`

---

## Context

The iPhone's first run asks its questions before any account exists, then asked for the account
before the coach wrote the first week: every route needed a Clerk session, and the week is written
from the profile, the goal, the sensitive zones and the consents stored server-side. The athlete
asked for the opposite order (2026-12-13): see the week first, then create the account to keep it.
That needs a profile the server can write to and plan from without a Clerk user.

## Decision

- **A guest is an `AthleteProfile` without a Clerk user.** `POST /api/v1/onboarding/guest`, with no
  token, creates one and returns `sg_` + 32 random bytes once. Only `guest_` + its SHA-256 is stored,
  in the existing `clerkUserId` column: no migration, no new variable, and a database leak hands out
  no usable token.
- **Creation is capped where it fails closed.** 3 a day per caller address, 200 an hour for
  everyone (`guestCreate`, `guestCreateAll`); a limiter that cannot answer refuses.
- **A guest token opens the onboarding routes only.** The API proxy lets a request with no Clerk
  user through only when it carries a guest token and targets the allowlist of
  `isGuestAllowedRequest` (profile, goal, physical notes, health grounds, consents, body weight,
  the week generation and its job); everything else is 401 as before. `getCurrentAthleteId` falls
  back to the living guest, so the handlers, the safety gate, the consent checks and the per-athlete
  limits run unchanged.
- **The account claims the guest.** `POST /api/v1/onboarding/claim` (Clerk session + guest token)
  rewrites the guest's `clerkUserId` to the user's. If that user already has a profile the claim is
  refused (409) and the guest erased: an existing account is never overwritten.
- **An unclaimed guest lives 48 h.** A token older than that resolves to nothing, and the existing
  privacy purge cron erases the profile and everything attached through `eraseAthleteData`.

## Options considered

- **Guest profile with a hashed bearer (chosen).** Reuses every handler and every guard; the new
  surface is two routes, one allowlist and one fallback.
- **Stateless generation: the app sends its answers, nothing is stored.** No guest rows, but the
  generator reads the stored profile, goal and consents; it would need a second input path, and the
  health consent would have no record before health data is processed.
- **Anonymous Clerk users.** Keeps one identity system, but Clerk bills and counts them, and turning
  one into an Apple or Google account is not a flow Clerk's native SDK offers.
- **App Attest on creation.** The right proof that the caller is the app; left out for now as it
  needs a key ceremony on both sides. The caps bound the cost until then.

## Consequences

- **Positive.** The week is shown before sign-up with no change to the generator, the safety gate or
  the consent model. Health data is still written only after the health consent, on a profile the
  athlete can keep or that disappears by itself.
- **Negative.** An unauthenticated route creates rows and can trigger AI spend: an attacker rotating
  addresses is bounded only by the global cap (200 guests an hour, each under the per-athlete
  generation limit). Guests count as athletes in raw profile counts for up to 48 h. A dead or
  unknown guest token on an allowed route answers 500 rather than 401 (the handlers' own "no
  session" error); the app falls back to asking for the account first.
- **Neutral.** `clerkUserId` now holds two shapes (`user_…`, `guest_…`); code that calls Clerk with it
  must not be reached by a guest, which the allowlist ensures.

## Amendment (2026-12-13): a profile the sign-in just provisioned steps aside

Seen in production the day the flow shipped: on sign-up, another request of the same session
provisioned the user's empty profile seconds before the claim, which was then refused and the guest —
with the week the athlete had just read — erased. `claimGuestAthlete` now treats an existing profile
that is not onboarded and younger than `FRESH_ACCOUNT_MS` (15 min) as that artefact: it is renamed to
a `guest_replaced_…` id, which the 48 h guest purge erases, and the guest takes the user's id. Any
other existing profile still refuses the claim.

## Amendment (2026-12-14): a guest may receive Apple Health

The sources now come before the week (SHARPIT-APP ADR-0066), so the generator reads a history. The
guest allowlist gains `POST /api/v1/apple-health/link`, `/health-samples` and `/health-workouts`:
the handlers already resolve the athlete from the token and refuse without the health consent. A
guest's import runs the deterministic inference only — `runBackgroundTasks` stops before the
activity narratives and the briefing (`isGuestAthlete`), so no model call is spent on a profile
nobody owns yet. OAuth providers stay closed: their hand-off needs a Clerk user. The health data of
an unclaimed guest is erased with it after 48 h.

## Amendment (2026-12-14): a guest may link Strava, Garmin, Withings and Google Calendar

The athlete's call the same day: a switch on the Sources page that opened the sign-up was read as
broken. The line above (« OAuth providers stay closed ») no longer holds.

- **Hand-off.** `POST /api/v1/<provider>/handoff` called with a guest token returns the provider's
  own sign-in URL instead of a Clerk ticket page: a guest has no Clerk user to sign a browser in as.
  The signed connect state (ten minutes, one provider) names the guest's profile; the provider
  callback already trusts that state alone when it arrives with no session (ADR-048), stores the
  tokens encrypted on the profile and lands on `/connect/<provider>/callback`, which ends the
  iPhone's session. The health consent is checked first (`requireProviderConnectConsent`).
- **Allowlist.** `POST /api/v1/{strava,garmin,withings,google}/{handoff,disconnect}`,
  `POST /api/v1/sync` and `GET /api/v1/sync-status`. The pull runs the deterministic inference only,
  as for Apple Health.
- **Claim.** The provider accounts are keyed by the profile, so they follow it to the Clerk user
  with no extra step.
- **Erasure.** A guest's rows used to go without a word to anyone. `purgeExpiredGuests` and a
  refused claim now revoke the grants at Strava, Google and Withings and end the Garmin
  registration first, while the tokens still work (`eraseGuest`).

Rejected: a ticket of our own redeemed by the hub (a second session mechanism to secure, for a page
that only redirects), and keeping the sign-up before any provider (the athlete's remark).

Cost: for up to 48 h a stolen guest token can pull and read nothing more than before — the guest
allowlist still has no read route for activities — but it can link or unlink a source on that
profile. A provider account already linked to another profile is refused by the unique provider id,
so a guest cannot take over an existing athlete's link.

## Amendment (2026-12-14): thirty guests a day per address, not three

Seen in production: the athlete's third first run of the day was answered 429, and the app — as
designed — asked for the account on Confidentialité, which read as the flow being broken. An address
is shared by many people behind a carrier's NAT or a club's Wi-Fi, so three a day would have sent
real newcomers to the sign-up wall too. `guestCreate` is now 30 per address per 24 h; the cost of
strangers' coach weeks stays capped by `guestCreateAll` (200 an hour) and the per-athlete generation
limit.

## Amendment (2026-12-14): a guest may remove its own goal

The wizard replaces a changed goal by deleting the earlier one and creating the new. `DELETE
/api/v1/goals/[id]` was outside the allowlist, so a guest who went back to change its goal was
answered 401 and sent to the sign-up. It is now allowed; the handler scopes the delete to the
caller's athlete, as for an account.

## Amendment (2026-12-14): a provider account held by a guest moves; held by an account, it is said

Seen in production: a guest linking Strava was answered « Connexion impossible » — `stravaAthleteId`
is unique and an earlier profile already held it (P2002 in the callback). One provider user still
feeds one athlete, and `claimProviderAccount` decides who: a row held by an unclaimed guest is
released to the profile linking it now (deleted, never revoked at the provider — the new link rides
the same grant); a row held by a real account stays, and the callback answers `linked_elsewhere`,
which the page and the app word as « déjà relié à un compte SharpIt ». Strava and Garmin, the two
with a unique provider id. Rejected: moving the link away from a real account (it would silently cut
that account's data), and a generic error (the athlete cannot tell a retry will never work).
