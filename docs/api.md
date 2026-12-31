# REST API v1

The account service exposes a small read/create API under `/api/v1`, only on a
server with accounts enabled (`OPENRADLR_ID=on`); without accounts the path is
not mounted and answers 404. See [ADR 0061](adr/0061-rest-api-v1.md) for the
reasoning.

The API is a thin view over the data the account already stores: profiles and
rides reflect the **last backup sync**, not live riding state. A created workout
reaches a device at its next sync (app start, after a ride, after signing in).

## Authentication and scopes

Create a personal API token under Profile → Account (`orad_pat_…`, see
[Accounts](accounts.md#api-tokens)). Send it on every request:

```bash
curl -H "Authorization: Bearer orad_pat_…" \
  https://app.openradlr.com/api/v1/me
```

- Only `Authorization: Bearer …` is accepted; browser cookies and query
  parameters are ignored.
- `read`: account summary, rider profile, rides and the workout library.
- `workouts:write`: create a workout. It does not imply `read`.
- Missing/unknown/revoked tokens get `401` with a `WWW-Authenticate: Bearer …`
  challenge; missing scopes get `403` with
  `error="insufficient_scope", scope="…"`.
- Responses are `Cache-Control: no-store`, JSON, and carry no CORS headers.
- A server without accounts does not mount `/api/v1` (404).

Errors are JSON objects with a stable code:

```json
{"error": "bad_power"}
```

## Endpoints

| Method and path | Scope | Returns |
| --- | --- | --- |
| `GET /api/v1/me` | `read` | `{created_s, riders: [{rider_id, name, linked_s, rides, snapshot_s}]}`. Never the email or passkeys. |
| `GET /api/v1/riders/{rider}` | `read` | Whitelisted profile fields from the rider's last snapshot (`name`, `weightKg`, `units`, `ftp`, `ftpSource`, `ftpDate`, `levelW`, …) and `goals`; never keys or snapshot settings. 404 for a rider outside the account or with no backup. |
| `GET /api/v1/rides?limit=&before=` | `read` | Account-wide ride summaries, newest first by `startedAt`: the stored record without `splits` and `curve`. `limit` defaults to 50 (max 200); `before` is a `startedAt` ms cursor (exclusive). Answer: `{rides, next_before}`. |
| `GET /api/v1/rides/{ride}` | `read` | The stored ride record: summary, splits and power curve (no per-second stream; the server never receives one for another device's rides). |
| `GET /api/v1/workouts` | `read` | `{workouts: [{id, name, description, at, updated_s}]}`; tombstones are not listed. |
| `GET /api/v1/workouts/{id}` | `read` | `{id, name, description, at, updated_s, xml, blocks}` with the canonical ZWO and parsed editor blocks. 404 for a missing or deleted workout. |
| `POST /api/v1/workouts` | `workouts:write` | Creates a workout and answers `201` with the stored representation (same shape as the detail). |

### Account-wide rides

A ride id can exist under several riders (devices) of the account. The API
returns one copy: the most recently stored one (ties by rider id). A ride
deleted at any rider of the account is excluded from both the list and the
detail. Records without a finite `startedAt` are skipped in the list. Because a
record may only be uploaded by a rider that consented to heart-rate backup,
heart-rate averages appear only when they were stored with consent; withdrawing
consent deletes them from the stored copies.

### Creating a workout

The request body uses the editor's block model, not raw XML:

```json
{
  "name": "Sweet spot 3x8",
  "description": "Three efforts with recovery",
  "blocks": [
    {"kind": "warmup", "durationS": 300, "from": 0.45, "to": 0.75},
    {"kind": "intervals", "repeat": 3, "durationS": 480, "from": 0.9, "offS": 240, "to": 0.55, "cadence": 90},
    {"kind": "cooldown", "durationS": 300, "from": 0.65, "to": 0.4}
  ]
}
```

- Block kinds: `steady`, `warmup`, `cooldown`, `ramp`, `intervals`,
  `freeRide`, `maxEffort`.
- Power is a fraction of FTP (`1.0` = 100 % FTP, `0`–`3`); durations are in
  seconds (positive); optional cadence is a whole number `1`–`250`.
- Limits: at most 500 expanded segments, at most 6 h total, name 1–80
  characters, description at most 500 characters, canonical XML at most 64 KB.
- The server validates with the same module and golden fixtures as the client
  (`openradlr-id::workout`), stores canonical ZWO and returns parsed blocks.
- A new workout gets a random id and a change date from the account service
  clock. `POST` only creates; editing and deleting through the public API are
  not part of v1. `at`/blank are ignored in the request.

Stable validation codes include `no_blocks`, `unknown_kind`, `bad_duration`,
`bad_power`, `bad_cadence`, `bad_repeat`, `too_many_segments`, `too_long`,
`bad_name`, `bad_description`, `bad_workout`, `not_zwo`, `no_section`,
`workout_too_large`, `too_many_workouts` and `quota_exceeded`. Request errors:
`bad_limit`, `bad_before`, `bad_json`, `json_required`, `payload_too_large`.
Insufficient storage (entry limit or 50 MB account quota) answers `507`.

## Limits and privacy

An account holds at most 500 workout entries (including tombstones) and its
backups and workouts share the 50 MB account quota (see
[Accounts](accounts.md#what-the-server-stores)). The API exposes only what is
already stored for the account: never another account's riders or rides, never
the email address, passkeys, rider private keys, image/binary secrets, or
snapshot settings. Heart-rate averages are returned only from copies stored
with the rider's consent. Deleting the account deletes everything the API can
read.
