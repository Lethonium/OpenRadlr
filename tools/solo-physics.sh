#!/bin/sh
# Regenerate only when the Rust physics change. Rust 1.99 (rustup target add
# wasm32-unknown-unknown), LLVM's wasm-ld and Binaryen 130 (wasm2js).
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rustc --edition 2021 --target wasm32-unknown-unknown --crate-type cdylib --emit=obj \
  -C opt-level=3 -C codegen-units=1 -C panic=abort tools/solo-physics.rs -o "$tmp/solo.o"
# Leave just the standard mathematical functions for Math in the browser.
printf '%s\n' atan sin cos pow > "$tmp/math"
wasm-ld "$tmp/solo.o" --no-entry --import-memory --allow-undefined-file="$tmp/math" \
  --export=solo_step --export=bike_mass --export=drag_area --export=rolling --export=air_density -o "$tmp/solo.wasm"
wasm2js "$tmp/solo.wasm" --all-features -Oz -o "$tmp/solo.js"
hash=$(cat server/crates/sim/src/physics.rs tools/solo-physics.rs | sha256sum | cut -d' ' -f1)
{
  echo '// Generated from openradlr-sim by tools/solo-physics.sh.'
  echo "export const sourceHash = \"$hash\";"
  sed -e "s/^import \* as env from 'env';/const env = Math;/" -e 's/[[:space:]]*$//' "$tmp/solo.js"
} > client/public/vendor/soloPhysics.js
