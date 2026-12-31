# API tokens — implementation plan

Date: 2026-12-31 · Spec: [2026-12-31-api-tokens-design.md](../specs/2026-12-31-api-tokens-design.md)

1. **Store.** Add the `api_tokens` table to the schema and the create/list/revoke/authenticate
   methods with the 20-token limit and once-a-minute `last_used_s` update. Store tests for
   hashing, listing, revocation, limit, cascade, throttling and opening an older database.
2. **Service.** Add `Scope`, token types, validation, creation, listing, revocation and
   authentication; tests for format, names, scopes, limit, revocation, cross-account
   isolation, sign-out survival and account cascade.
3. **Bearer helper and HTTP.** New `bearer` module with strict header parsing and RFC 6750
   responses; token management routes under the cookie session with tests for auth,
   same-origin JSON, no-store, one-time secret, bad input, limit and idempotent revocation.
4. **Client.** Account client methods and tests; `AccountFlow` token state and tests;
   Account page section, confirmation dialog and styles; i18n keys in all four languages;
   render `tokenRows` test.
5. **Docs and verification.** Update `docs/accounts.md`, add ADR 0059, run `make check`, and
   inspect the Account page at desktop, tablet and phone sizes (including German).
