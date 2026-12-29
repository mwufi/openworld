#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."

# Only the garden uses Godot. It can be exported with no Node installation.
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
"${GODOT:-godot}" --headless --path examples/garden/godot --export-release Web "$stage/world.html"
dest=dist/garden
mkdir -p "$dest"
cp "$stage"/world*.js "$stage/world.pck" "$stage/world.wasm" examples/garden/web/*.js examples/garden/web/index.html "$dest/"
cat examples/garden/godot-license.txt examples/garden/godot-third-party.txt > "$dest/licenses.txt"

# Even with PWA export off, Godot 4.7.2 asks for the service worker
# registration. Browsers can deny that request in a third-party frame.
# Embedded gardens have no service worker or update callback to install.
sed 's/function _godot_js_pwa_cb(p_update_cb){/function _godot_js_pwa_cb(p_update_cb){if(self!==self.top)return;/' \
  "$stage/world.js" > "$dest/world.js"
