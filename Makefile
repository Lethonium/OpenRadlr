# OpenRadlr — common tasks. Run `make` to see all targets.
#
# Rust and Node are optional on the host: if `cargo` or `npm` is missing,
# the targets run the tools in throwaway Docker containers instead.
# Podman works too: without `docker` on the PATH, `podman` is used (override
# with CONTAINER=...); `podman compose` needs podman-compose or docker-compose.
# The tool containers run without SELinux labels, so they can read the repo
# without relabelling it (Docker and hosts without SELinux ignore this).

SHELL := /bin/bash
.DEFAULT_GOAL := help

CONTAINER ?= $(if $(shell command -v docker 2>/dev/null),docker,$(if $(shell command -v podman 2>/dev/null),podman,docker))
COMPOSE ?= $(CONTAINER) compose
RUN_TOOL := $(CONTAINER) run --rm -t --security-opt label=disable
RUST_IMAGE ?= rust:1-bookworm
NODE_IMAGE ?= node:22-alpine
HEALTH_TIMEOUT ?= 90

# Build number shown in the menu and /api/info (compose passes these as build args).
export OPENRADLR_BUILD_SHA ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)
export OPENRADLR_BUILD_DATE ?= $(shell date -u +%Y-%m-%dT%H:%MZ)
# `make update` pulls first, so the commit above is the one before the pull: its build
# names the commit it pulled, read when it builds. A label given from outside is kept.
ifeq ($(origin OPENRADLR_BUILD_SHA),file)
  PULLED_BUILD = OPENRADLR_BUILD_SHA=$$(git rev-parse --short HEAD) OPENRADLR_BUILD_DATE=$$(date -u +%Y-%m-%dT%H:%MZ)
endif

ifneq ($(shell command -v cargo 2>/dev/null),)
  CARGO := cd server && cargo
else
  CARGO := $(RUN_TOOL) -v "$(CURDIR)":/src -w /src/server -v openradlr-cargo-registry:/usr/local/cargo/registry -v openradlr-cargo-target:/src/server/target $(RUST_IMAGE) sh -c 'rustup component add clippy rustfmt >/dev/null 2>&1; cargo "$$@"' cargo
endif

ifneq ($(shell command -v node 2>/dev/null),)
  NODE := node
else
  NODE := $(RUN_TOOL) -v "$(CURDIR)":/src -w /src $(NODE_IMAGE) node
endif

ifneq ($(shell command -v npm 2>/dev/null),)
  NPM := cd client && npm
else
  NPM := $(RUN_TOOL) -v "$(CURDIR)":/app -w /app/client $(NODE_IMAGE) npm
endif

ifneq ($(shell command -v npm 2>/dev/null),)
  NPM_LANDING := cd landing && npm
else
  NPM_LANDING := $(RUN_TOOL) -e PUBLIC_SITE_URL -v "$(CURDIR)":/app -w /app/landing $(NODE_IMAGE) npm
endif

.PHONY: help
help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"; printf "\nUsage: make \033[36m<target>\033[0m\n"} \
		/^[a-zA-Z0-9_-]+:.*?##/ { printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2 } \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)

##@ Run

.PHONY: setup
setup: ## Create .env from .env.example, or add settings that are new there
	@if [ -f .env ]; then sh tools/env-sync.sh .env.example .env; \
	else cp .env.example .env && echo "Created .env — adjust it if needed."; fi

.PHONY: up
up: setup ## Build and start in the background, then wait until healthy
	$(COMPOSE) up -d --build --remove-orphans
	@$(MAKE) --no-print-directory health
	@echo "OpenRadlr is running: http://localhost:$$(grep -E '^OPENRADLR_HTTP_PORT=' .env | cut -d= -f2 | grep . || echo 8080)"

.PHONY: down
down: guard ## Stop and remove the containers (asks first if riders are on; FORCE=1 skips)
	$(COMPOSE) down

.PHONY: restart
restart: guard ## Restart the containers without rebuilding (asks first if riders are on; FORCE=1 skips)
	$(COMPOSE) restart

.PHONY: logs
logs: ## Follow the logs
	$(COMPOSE) logs -f --tail=200

.PHONY: guard
guard: # Ask before dropping riders: used by update, restart and down (FORCE=1 skips it)
	@if [ -n "$(FORCE)" ]; then exit 0; fi; \
	out=$$($(COMPOSE) exec -T server openradlr-server players 2>/dev/null) || { echo "No running server to check for riders — continuing."; exit 0; }; \
	n=$$(printf '%s\n' "$$out" | head -1); \
	case "$$n" in ''|*[!0-9]*) echo "Could not read the rider count — continuing."; exit 0;; esac; \
	[ "$$n" -gt 0 ] || exit 0; \
	where=$$(printf '%s\n' "$$out" | tail -n +2 | awk -F'\t' '{ printf "%s%s on %s", (NR > 1 ? ", " : ""), $$1, $$2 }'); \
	if [ "$$n" -eq 1 ]; then who="1 rider is"; else who="$$n riders are"; fi; \
	echo "$$who on the server right now ($$where)."; \
	echo "This restarts it and drops them."; \
	if [ ! -t 0 ]; then echo "No terminal to ask on: run with FORCE=1 to go ahead anyway."; exit 1; fi; \
	read -r -p "Go ahead anyway? [y/N] " answer; \
	case "$$answer" in y|Y|yes|YES) ;; *) echo "Aborted, nothing changed."; exit 1;; esac

.PHONY: ps
ps: ## Show container status
	$(COMPOSE) ps

.PHONY: health
health: ## Wait until the server reports healthy
	@echo -n "Waiting for the server to become healthy"; \
	for i in $$(seq 1 $(HEALTH_TIMEOUT)); do \
		if $(COMPOSE) exec -T server openradlr-server healthcheck >/dev/null 2>&1; then echo " ok"; exit 0; fi; \
		echo -n "."; sleep 1; \
	done; \
	echo " timed out"; $(COMPOSE) logs --tail=50 server; exit 1

##@ Deploy

.PHONY: update
update: setup guard ## Pull, rebuild and restart (asks first if riders are on; FORCE=1 skips)
	@if [ -n "$$(git status --porcelain --untracked-files=no)" ]; then \
		echo "Local changes found — commit or stash them before updating."; exit 1; fi
	git pull --ff-only
	@$(MAKE) --no-print-directory setup
	$(PULLED_BUILD) $(COMPOSE) build --pull
	$(COMPOSE) up -d --remove-orphans
	@$(MAKE) --no-print-directory health
	$(CONTAINER) image prune -f >/dev/null
	@echo "Updated to $$(git rev-parse --short HEAD)."

.PHONY: build
build: ## Build the Docker image without starting it
	$(COMPOSE) build --pull

##@ Develop

.PHONY: dev
dev: ## Run the server locally with cargo on http://localhost:8080 (reads .env.dev, Strava keys from .env)
	cd server && set -a && { [ ! -f ../.env.dev ] || . ../.env.dev; } && \
		{ [ -n "$${OPENRADLR_STRAVA_CLIENT_ID:-}" ] || [ ! -f ../.env ] || eval "$$(grep -E '^OPENRADLR_STRAVA_CLIENT_(ID|SECRET)=' ../.env)"; } && \
		{ [ -z "$${OPENRADLR_STRAVA_CLIENT_ID:-}" ] || OPENRADLR_PUBLIC_URL="$${OPENRADLR_PUBLIC_URL:-http://localhost:8080}"; } && set +a && \
		OPENRADLR_STATIC_DIR=../client/public OPENRADLR_ROUTE_FILE=../routes/rolling-hills.json \
		OPENRADLR_BIND=127.0.0.1:8080 RUST_LOG=$${RUST_LOG:-info,openradlr_server=debug} cargo run --bin openradlr-server

.PHONY: dev-id
dev-id: ## Like dev, with accounts on http://localhost:8090 (codes by mail with the OPENRADLR_SMTP_* settings in .env, else in the log)
	sh tools/dev-id.sh

.PHONY: test
test: test-server test-client test-landing ## Run all tests

.PHONY: test-server
test-server: ## Run the Rust tests (simulation, server, end-to-end)
	$(CARGO) test --workspace

.PHONY: test-client
test-client: ## Run the browser client tests
	$(NPM) test

.PHONY: test-landing
test-landing: ## Build the landing page and run its tests
	$(NPM_LANDING) ci --no-audit --no-fund
	@# The example origin makes dist.test.js check the self-hosted case (nothing hard-codes openradlr.com).
	export PUBLIC_SITE_URL=https://rides.example.org; $(NPM_LANDING) run build
	export PUBLIC_SITE_URL=https://rides.example.org; $(NPM_LANDING) test

.PHONY: lint
lint: lint-server lint-client ## Check formatting and lints

.PHONY: lint-server
lint-server: fmt-check ## rustfmt check and clippy with warnings as errors
	$(CARGO) clippy --workspace --all-targets -- -D warnings

.PHONY: lint-client
lint-client: client/node_modules ## ESLint for the browser client
	$(NPM) run lint

.PHONY: screenshot
screenshot: client/node_modules ## Screenshot of the running client (start it first, e.g. `make dev`; pass ARGS="--out shot.png")
	$(NPM) run screenshot -- $(ARGS)

.PHONY: world-shots
world-shots: client/node_modules ## Shoot the world shot list against the running client (start it first, e.g. `make dev`; pass ARGS="--out dir")
	$(NPM) run world-shots -- $(ARGS)

.PHONY: menu-shots
menu-shots: client/node_modules ## Shoot every menu state against the running client (start it first; pass ARGS="--out dir [--only a,b]")
	$(NPM) run menu-shots -- $(ARGS)

client/node_modules: client/package.json
	$(NPM) install --no-audit --no-fund
	@touch $@

.PHONY: fmt
fmt: ## Format the Rust code
	$(CARGO) fmt --all

.PHONY: fmt-check
fmt-check: ## Check the Rust formatting without changing files
	$(CARGO) fmt --all -- --check

.PHONY: hooks
hooks: ## Install the git hooks (pre-commit and pre-push)
	@command -v pre-commit >/dev/null 2>&1 || { \
		echo "pre-commit not found. Install it first with:"; \
		echo "  uv tool install pre-commit    # or: pipx install pre-commit"; \
		exit 1; \
	}
	pre-commit install --install-hooks

.PHONY: hooks-update
hooks-update: ## Update the pinned hook versions
	pre-commit autoupdate

.PHONY: secrets-baseline
secrets-baseline: ## Rebuild .secrets.baseline after reviewing the new findings
	@command -v uvx >/dev/null 2>&1 || { \
		echo "uvx not found. Run:"; \
		echo "  pipx run --spec detect-secrets==1.5.0 detect-secrets scan --baseline .secrets.baseline"; \
		exit 1; \
	}
	uvx --from detect-secrets==1.5.0 detect-secrets scan --baseline .secrets.baseline

.PHONY: check
check: lint test ## Everything CI runs

.PHONY: routes
routes: ## Regenerate the bundled map's road network and routes (tools/valley-map.mjs)
	$(NODE) tools/valley-map.mjs

.PHONY: bay-mountain
bay-mountain: ## Grow the mountain of the bay's islands (tools/bay-mountain.mjs)
	$(NODE) tools/bay-mountain.mjs

.PHONY: bay-climb
bay-climb: ## Trace the climb of the bay's islands on the bare mountain (tools/bay-climb.mjs)
	$(NODE) tools/bay-climb.mjs

.PHONY: bay-photos
bay-photos: client/node_modules ## Photograph the bay's islands from above for their 2D map (start the server first; takes hours without a GPU)
	$(NPM) run bay-photos -- $(ARGS)

.PHONY: bay-crossing
bay-crossing: ## Trace the crossing of the bay's islands: road, high bridge and lane (tools/bay-crossing.mjs)
	$(NODE) tools/bay-crossing.mjs

.PHONY: bay-forest
bay-forest: ## Trace the ways of Forest Island and the lane to its bridge (tools/bay-forest.mjs)
	$(NODE) tools/bay-forest.mjs

.PHONY: bay-beach
bay-beach: ## Trace the ways of Beach Island and the lane over Bridge Island (tools/bay-beach.mjs)
	$(NODE) tools/bay-beach.mjs

.PHONY: bay-terraces
bay-terraces: ## Lay out the olive terraces of the bay's island (tools/bay-terraces.mjs)
	$(NODE) tools/bay-terraces.mjs

.PHONY: bay-lane
bay-lane: ## Look up what the crossing of the bay's islands needs to know of the land (tools/bay-lane.mjs)
	$(NODE) tools/bay-lane.mjs

.PHONY: bay-ground
bay-ground: ## Compute the ground files of the bay's island (tools/bay-ground.mjs)
	$(NODE) tools/bay-ground.mjs

.PHONY: bay-routes
bay-routes: ## Write the road map of the bay's island and its routes (tools/bay-routes.mjs)
	$(NODE) tools/bay-routes.mjs

.PHONY: person
person: client/node_modules ## Rebuild the rider's body from MakeHuman's CC0 mesh (tools/person/build.mjs; needs Node and the network once)
	$(NODE) tools/person/build.mjs

.PHONY: trees
trees: ## Measure Cinematic's grown trees again for the real-time ones (tools/trees/outlines.mjs)
	$(NODE) tools/trees/outlines.mjs

.PHONY: lock
lock: ## Create or refresh server/Cargo.lock (commit it afterwards)
	$(CARGO) generate-lockfile

.PHONY: clean
clean: ## Remove build output and local dependencies
	rm -rf server/target client/node_modules
