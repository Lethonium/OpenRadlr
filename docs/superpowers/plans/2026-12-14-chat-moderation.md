# Report, block and a word filter for chat — implementation plan

Spec: [2026-12-14-chat-moderation-design.md](../specs/2026-12-14-chat-moderation-design.md). Each step starts with a
failing test.

1. **Filter** (`server/crates/server/src/moderation.rs`): `mask_offensive` with the word and stem lists; tests for
   masking, case/accents/digits, stretched letters, stems, false positives and a trailing `!`.
2. **Names and chat**: `sanitise_name` and `sanitise_chat` mask; tests in `game.rs`.
3. **Recent chat and reports**: `RecentChat`, `ReportReason`, `Report`; `GameCore::report` and the studio's, through
   the `Game` trait; the runtime logs the report. Tests: names and recent chat, no self, bot or unknown rider.
4. **Protocol and session**: `ClientMessage::Report`, `PlayerCommand::Report`, `Command::Report`; the session's report
   bucket (`report_rate_limited`). Tests: forwarding, limit.
5. **Client messages**: `ClientMessages.report`, `Connection.report`; test in `net.test.js`.
6. **Block list** (`client/public/js/ride/blocklist.js`) as a device key; tests.
7. **Sheet** (`client/public/js/view/riderActions.js`, markup in `index.html`, `m-confirm` kit); tests.
8. **Markers** in `renderRiderList` and `appendFeed`; wiring in `main.js` (`initModeration`), chat from blocked riders
   dropped; tests in `riderPick.test.js`.
9. **Text** in en, de, fr and es; preload list (`npm run preload`).
10. **Docs**: `docs/protocol.md` (Moderation), `docs/deploy.md` (Reports).
11. **Verify**: `make check`; screenshots of the drawer and the sheet at 1440×900, 1180×820 and 390×844, and in German.
