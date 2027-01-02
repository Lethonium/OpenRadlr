# AGENTS.md — OpenRadlr

Guidance for AI agents working in this repo. **Read `CONTRIBUTING.md` first** — it
defines the workflow (TDD, dependency injection, code style) and this file does not
repeat it. Here is the operational knowledge on top of that.

## Running locally
- `make dev` — Rust server on 127.0.0.1:8080, serves `client/public` statically
  (`OPENRADLR_STATIC_DIR=../client/public`, route file `rolling-hills.json`).
  Cold cargo build takes ~75s. It reads `.env.dev` if present (gitignored; see
  `.env.dev.example`): e.g. all routes, or Strava as in production.
- `make dev-id` — like `make dev` with accounts (ADR 0032) on 127.0.0.1:8090; codes go
  out with the `OPENRADLR_SMTP_*` settings from `.env`, else to the log. See `docs/accounts.md`.
- `make up` — Compose stack, with Docker or Podman (creates `.env` from `.env.example`
  via `make setup`). Without `docker` on the PATH the Makefile uses `podman`
  (override with `CONTAINER=...`); the routes and Caddyfile mounts carry `:z` for
  SELinux hosts, the video folder is labelled by hand (`docs/deploy.md`, Videos).
- The client is plain ES modules — **no build step**. But the start menu fetches
  `/api/info` on load; served statically without a backend, it renders with an empty
  route list. A meaningful UI check requires the real server (or `make up`).

## Testing
- `make check` = lint + all tests; it runs exactly what CI runs. Run it before
  claiming anything is done.
- `make hooks` installs the pre-commit and pre-push git hooks: pre-commit
  checks the files being committed, pre-push runs `make lint`. The full check
  is left to CI (see CONTRIBUTING.md, [Git hooks](CONTRIBUTING.md#git-hooks)).
- Client: `node --test "test/**/*.test.js"` (plain node, fakes for sockets/timers/
  storage/devices — no browser needed). Server: `cargo test --workspace`, including
  the end-to-end WebSocket tests in `server/crates/server/tests/`.
- New behaviour starts with a failing test (see CONTRIBUTING.md for the rules:
  one reason to fail per test, no sleeps, time/RNG/I/O injected).

## Menu design
- Menus (start, profile, ride menu, popovers, dialogs; not the HUD) follow one design
  system: read `.claude/skills/openradlr-menu-ui/SKILL.md` before building or changing
  one. Tokens and controls are in `client/public/menu.css`; the clickable reference is
  `docs/superpowers/specs/2026-12-05-menu-style-preview.html`.

## UI verification (screenshots)
- `playwright` is a client devDependency; `client/screenshot.mjs` drives the
  running server with headless chromium. Start the app first (`make dev`), then:
    make screenshot ARGS="--out shot.png"   # or: cd client && npm run screenshot -- [url] [--width n] [--height n] [--wait ms]
  It prints the saved path; default output is `~/.cache/openradlr/screenshots/`.
  Keep screenshots out of the repo (that cache dir, not `/tmp`).
- On a fresh machine: `cd client && npx playwright install chromium` (the npm
  package does not bundle browsers).
- No local node/Chromium (the Makefile then falls back to a `node:22` container,
  which has neither browsers nor access to the host's `localhost`): run the target in
  the Playwright image matching the version in `client/package.json` (tag
  `v<version>-noble`), on the host network:
    make screenshot NPM="docker run --rm --network host -v $PWD/client:/app -v $HOME/.cache/openradlr:/root/.cache/openradlr -w /app mcr.microsoft.com/playwright:v1.65.0-noble npm" ARGS="--out shot.png"
- A fresh headless browser has empty localStorage → the Rider panel shows default
  profile values (165.3 lb, FTP 200 W), not real data.
- Client *tests* stay plain node (no browser); Playwright is for ad-hoc UI
  verification, not the test suite.

## Performance (frame rate)
- `/bench.html` is the measuring stick for the 3D world: the owner runs it on their
  phone, tablet and Mac and pastes the report (`docs/performance-bench.md`). Judge a
  performance change by a before/after bench run on a real device, never by headless
  Chromium here (no GPU: software GL at ~1 fps).

## Issues and pull requests (via `gh`)
- Repo: `github.com:Lethonium/OpenRadlr` (local dir may be named Open-Ride).
- Issues are referenced by number in code comments and PR descriptions (`#73`).
  Look them up with `gh issue view <n>` when a change mentions one.
- PRs: short description of *why*, focused (refactorings split from behaviour
  changes), Conventional Commit messages with imperative descriptions (see
  `CONTRIBUTING.md` and `docs/releases.md`).

## Documentation conventions
- **Protocol changes:** update `docs/protocol.md`, both sides, bump
  `PROTOCOL_VERSION` for breaking changes.
- **Structural decisions:** add an ADR to `docs/adr/` (NNNN-short-name.md;
  context, decision, consequences).
- **Feature design:** significant features go through the superpowers workflow —
  a design spec and an implementation plan in `docs/superpowers/{specs,plans}/`
  (see the 2026-10-19 examples). Follow that pattern for new features.
- **CHANGELOG.md:** written by Release Please from the PR titles; don't edit
  it. The Conventional Commit PR title is the release note, so make it say
  what changes for the user (see `docs/releases.md`).

## Key layout
- `client/public/` — browser app (`js/` modules, `index.html`, `styles.css`;
  UI text lives in `js/i18n/{en,de,fr,es}.js`, see ADR 0017; the landing page
  has its own dictionaries in `landing/src/i18n/`, see `landing/README.md`);
  `client/test/` — node tests; one composition root per page (`main.js`, `workbench.js`, `cockpit/main.js`)
- `client/public/bay/` — the engine of the Bay Islands (ADR 0057): not linted, own Three.js, never imports from `js/`;
  `client/public/js/bay/` is the only code that reaches into it
- `server/crates/sim/` — pure simulation (no I/O, async or third-party deps);
  `server/crates/server/` — game core + WebSocket server; `tests/` — e2e
- `routes/` — bundled route JSON (regenerate with `make routes`)
- `tools/bikes/` — the detailed bikes as Blender scripts (`make bikes`, ADR 0062); edit these, not the meshes in
  `assets/riders/bikes/`
- `docs/` — protocol, ADRs, feature docs; `.superpowers/` — workflow state
