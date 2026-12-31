# 59. API tokens

Date: 2026-12-31 · Status: accepted · Builds on [ADR 0032](0032-accounts-with-signed-rider-keys.md)

## Context

Accounts can only be used from the browser through an HttpOnly session cookie. Scripts,
training-log tools and the coming REST API and MCP endpoint need an explicit credential that
is scoped, revocable and never sent automatically by the browser.

## Decision

- **Token format.** `orad_pat_` plus 43 base64url characters from 32 random bytes drawn from
  the injected `Entropy`. Only a SHA-256 hash and a short display prefix are stored; the
  plaintext is returned once at creation.
- **Storage.** An `api_tokens` table holds `id`, the account, name, hash, prefix, canonical
  scopes, creation time and last-used time. Account deletion cascades. `last_used_s` is written
  at most once per minute on a valid authentication. Limits: 20 tokens per account, names
  1–60 printable characters, at least one known scope.
- **Scopes.** `read` (profiles, rides, workout list and detail, including consented
  heart-rate averages) and `workouts:write` (create workouts; does not imply `read`).
- **Two separate authentication paths.** Token management is under `/id/v1/tokens`, uses the
  session cookie and the existing same-origin JSON protection. Anything else authenticates
  only with `Authorization: Bearer …` through `openradlr-id`'s bearer helper, never cookies
  or query parameters, with RFC 6750 `WWW-Authenticate` challenges, no CORS headers and
  `Cache-Control: no-store`. The bearer helper is not wrapped by the cookie routes'
  same-origin middleware. Revocation deletes the row, so a revoked token is refused on its
  next request.

## Consequences

- REST API and MCP endpoints can share the bearer helper and require explicit scopes.
- Management endpoints remain unreachable with a token, and API endpoints with a browser
  cookie: a stolen cookie cannot mint tokens, and a leaked token cannot manage tokens.
- Tokens have no expiry yet; rotating means revoking and creating a new one. Signing out of
  the browser does not revoke tokens; account deletion does.
- Changing the scope model later means migrating stored scope strings; unknown scopes fail
  closed during authentication.
