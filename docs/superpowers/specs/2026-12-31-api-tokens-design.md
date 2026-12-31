# API tokens — design

Date: 2026-12-31 · Issue: #340 · ADR: [0059](../../adr/0059-api-tokens.md)

## Goal

Riders create, name, scope and revoke personal access tokens under Profile → Account so
scripts and future API/MCP endpoints can use an explicit bearer credential instead of the
browser session cookie.

## Server

- `openradlr-id::store`: `api_tokens` table, create with limit, list, revoke, authenticate
  with throttled `last_used_s`.
- `openradlr-id::service`: `Scope` (`read`, `workouts:write`), `TokenInfo`, redacted
  `TokenSecret`, `create_token`, `tokens`, `revoke_token`, `authenticate_token`.
- `openradlr-id::bearer`: strict `Authorization: Bearer` parsing, required-scope check,
  RFC 6750 responses (401 invalid/missing, 403 insufficient_scope) with no-store and no CORS.
- `openradlr-id::http`: `GET /v1/tokens`, `POST /v1/tokens`, `DELETE /v1/tokens/{id}` under
  the cookie session and `same_origin_json`. Revocation is idempotent: 204 for any id not
  owned by the caller. `POST` returns the secret once; `GET` never does.

## Client

- `AccountClient`: `tokens()`, `createToken(name, scopes)`, `revokeToken(id)`.
- `AccountFlow`: token list, availability (hidden when an older server answers 404/405),
  create/revoke with token-local error state, one-time secret in state only until dismissed
  or signed out.
- Profile → Account: API tokens group with list (name, prefix, scopes, created, last used),
  create form (name + two scope checkboxes with heart-rate disclosure), one-time secret panel
  with Copy and warning, revoke confirmation. All strings in `en`, `de`, `fr`, `es`.

## Docs

- `docs/accounts.md`: token section, storage table, English/German privacy text.
- ADR 0059 and this design/plan pair.
