# 61. REST API v1

Date: 2026-12-31 · Status: accepted · Builds on [ADR 0059](0059-api-tokens.md), [ADR 0060](0060-account-workout-library.md)

## Context

Riders and coaches want to read training data and create workouts from scripts,
training-log tools and future MCP integration. The data already lives in the
account service (profile snapshots, goals, rides, account workout library), and
API tokens with scopes and a bearer helper exist (#340). The API must not leak
data across accounts, must not weaken the browser management endpoints, and must
be honest about the fact that profiles and rides are the last backup, not live
state.

## Decision

- **Mounting.** A new `openradlr-id::api` router is nested at `/api/v1` by the
  game server only when accounts are enabled; without accounts the path is not
  mounted (404).
- **Authentication.** Every endpoint authenticates only through the bearer
  helper (`Authorization: Bearer …`), never cookies or query parameters. `read`
  covers all GETs; `workouts:write` is required for `POST /api/v1/workouts` and
  does not imply `read`. Responses and errors are JSON, `Cache-Control:
  no-store`, have no CORS headers, and use RFC 6750 challenges.
- **Read endpoints.** `GET /api/v1/me` returns account timestamps and riders,
  never email or passkeys. `GET /api/v1/riders/{rider}` returns an explicit
  whitelist of profile fields from the stored snapshot plus `goals`, never
  keys, settings or other riders, 404 for riders outside the account or without
  a backup. `GET /api/v1/rides` returns account-wide summaries (stored record
  without `splits` and `curve`) ordered by `startedAt` descending with exclusive
  `startedAt` cursor pagination (`limit` default 50, max 200); copies of the
  same ride id across riders are deduplicated by newest `stored_s` (tie by
  rider id), and rides deleted at any rider are excluded. `GET
  /api/v1/rides/{ride}` returns the stored record, including splits and power
  curve; the server has no per-second stream for other devices' rides.
- **Workouts.** `GET /api/v1/workouts` lists summaries without tombstones,
  `GET /api/v1/workouts/{id}` returns canonical ZWO and parsed blocks, and
  `POST /api/v1/workouts` accepts the editor block model (`{name, description?,
  blocks}`) validated by the shared `openradlr-id::workout` module, stores
  canonical ZWO with a random id and a server-clock change date, and answers
  201 with the stored representation. Public edit/delete is out of scope for
  v1; the client sync endpoints under `/id/v1/workouts` remain cookie-protected.
- **Errors and limits.** Errors are `{"error": "code"}` with stable codes and
  `Cache-Control: no-store`; body limits and validation limits (500 segments,
  6 h, power 0–3, cadence 1–250, name/description lengths) are shared with the
  client. The 50 MB account quota and 500-workout entry limit apply; over-limit
  storage answers 507 with `quota_exceeded` / `too_many_workouts`.

## Consequences

- The account service has one API surface for scripts and future MCP tools
  using the existing token scopes; the browser-only token management endpoints
  remain unreachable with a token.
- API reads reflect the last backup/sync; a created workout appears on devices
  at their next sync (app start, after a ride, after sign-in).
- Adding an endpoint or exposing a new profile field requires updating the
  explicit whitelists here and in `docs/api.md`, keeping accidental secret
  exposure out.
- Because the API is mounted only with accounts, servers without accounts and
  their static fallback keep answering 404 for `/api/v1`.
