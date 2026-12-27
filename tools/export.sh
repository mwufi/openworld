#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# Only the garden uses Godot. It can be exported with no Node installation.
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
"${GODOT:-godot}" --headless --path godot --export-release Web "$stage/world.html"
dest=dist/garden
mkdir -p "$dest"
cp "$stage"/world*.js "$stage/world.pck" "$stage/world.wasm" garden/*.js garden/index.html "$dest/"
cat godot-license.txt godot-third-party.txt > "$dest/licenses.txt"
