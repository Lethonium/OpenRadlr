# Report, block and a word filter for chat — design

Date: 2026-12-14. Branch `feat/chat-moderation`, based on `main`.

## Intent

App Review asked for a screen recording that shows "any user-generated content, including the required content
reporting and blocking mechanisms" (guideline 2.1, information needed, for the first iOS submission). OpenRadlr has
user-generated content: rider names and chat (to everyone on a map, or in a studio room). Guideline 1.2 asks such an
app for a filter, a way to report, a way to block and published contact details. We had none of the first three.

The same holds on the web and Android, so this is one feature for every client, not an iOS special case.

## Goals

- **Filter**: offensive words in chat and rider names are masked on the server, for every client and app version.
- **Report**: any rider can report another human rider with a reason (messages, name, other). The operator sees it,
  with what that rider said as the server saw it.
- **Block**: any rider can block another rider on their device; the blocked rider's chat no longer shows. Unblock
  from the same place.
- Reachable where the content is: a tap on another rider in the Riders drawer or on their chat line.

## Non-goals

- Server-side bans, mutes or an admin UI. Reports go to the log; the operator acts by hand (and can restart with a
  route closed, or block an IP in the proxy). Worth a follow-up if reports become frequent.
- Blocking that hides the rider in the 3D world or the lists: they still ride on the same road; blocking is about
  what they say.
- Filtering by a remote service or machine learning.

## Design

### Server

- `moderation.rs`: `mask_offensive(text)` replaces each offensive word by one `*` per character. A built-in list of
  whole words and of stems (any ending), in English, German, French and Spanish. Words are compared lower case,
  without accents, with digits read as letters (`sh1t`) and runs of a letter collapsed (`fuuuck`). Only whole words
  match, so `Scunthorpe`, `assessment` and `fickle` stay.
- `sanitise_name` and `sanitise_chat` call it, so the valley worlds, the studio and OpenBikeNet names are all covered.
- `RecentChat` keeps each rider's name and last 5 chat lines per world, and for 5 minutes after they left, so someone
  who says something abusive and leaves at once can still be reported with it.
- New client message `report { rider_id, reason }`. The session limits it (3 at once, then one every 20 s,
  `report_rate_limited`). The game core returns a `Report` (both names, reason, recent chat) or nothing for oneself,
  bots and unknown riders; the runtime logs it at `WARN` under the target `openradlr::report`. Keeping the core pure
  keeps it testable; the log is the one side effect.
- Additive to the protocol: no `PROTOCOL_VERSION` bump. An older server answers `report` with `bad_message` (an error
  line in the feed); the server delivers the client, so both update together.

### Client

- `ride/blocklist.js`: blocked names (case and spaces ignored) in the device key `openradlr.blocked`. By name, since a
  rider id is new on every ride.
- `view/riderActions.js`: the sheet (menu kit `m-confirm`): the rider's name, one sentence on what Report and Block
  do, the reason as an `m-seg`, then Cancel, Block/Unblock (`m-danger`) and Report (primary). Cancel has the focus; Esc
  and back close it (panel stack).
- `renderRiderList` marks other humans of this server (`data-rider-id`) and badges blocked ones; `appendFeed` marks
  chat lines from other riders. The rider list is redrawn several times a second, so a click on a row can miss:
  `createTapPicker` remembers the row on `pointerdown` and opens the sheet on `pointerup` only if the pointer moved
  less than 10 px (a scroll that starts on a row, or one the browser takes over with `pointercancel`, opens nothing).
  The same detection serves chat lines: on iOS a tap on a plain text line gives no `click` but starts a text
  selection, so rows and lines are `role="button"` without text selection. While a finger is on a row the rider
  list is not redrawn (at most 1.5 s), since iOS sends the release to the replaced row. Enter or Space from the
  keyboard. Incoming chat from a
  blocked name is dropped. A hint under the list says what a tap does.

## Trade-offs

- `report` has no reply: the client confirms it at once, also when the server drops it (a rider it no longer knows,
  a tampered id). Only the rate limit comes back, as `report_rate_limited`. A reply would add a message type for little
  gain; the operator sees every report that counts.
- No metric yet. A counter such as `openradlr_reports_total{reason}` on `/internal/metrics` would let operators alert
  on report volume; a follow-up.

## Privacy

Reports put two rider names and up to 5 chat lines into the server log. The server keeps a rider's last chat lines
in memory while they ride and for 5 minutes after. Operators should say so, and how long logs
are kept, in their privacy policy (docs/deploy.md, "Reports"). Blocks never leave the device.

## Testing

Server unit tests for the filter (masking, false positives, evasions), recent chat, the report in both worlds and the
session's limit. Client tests for the block list, the sheet (reason, report, block, unblock, cancel, Esc), the
markers in the rider list and feed, and the `report` message.
