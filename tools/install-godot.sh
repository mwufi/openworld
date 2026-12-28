#!/bin/sh
# Share the same Linux editor and web templates between CI and Docker.
set -eu
bin_dir=${1:?Pass the absolute bin directory for Godot}
version=4.7.2
case "$(uname -m)" in
  x86_64)
    arch=x86_64
    editor_sha=cadd3204e728a35d3f13adb7fd0d7902636b79f6b95c40c265eb73b6c35329e4
    ;;
  aarch64|arm64)
    arch=arm64
    editor_sha=5dd0d86405cf7e8adf79fb6377b38ba682a2846cb378ffe5364f38c01ad29b9d
    ;;
  *) echo "Unsupported Godot build architecture: $(uname -m)" >&2; exit 1 ;;
esac
templates_sha=f298490b8d44d934be425a5a65a51bf15f422428b229a06a6e11d9ffea248011

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cd "$stage"
release="https://github.com/godotengine/godot/releases/download/$version-stable/Godot_v$version-stable"
# GitHub occasionally resets the release transfer mid-download (curl 56).
# Retry from a new output file. Both downloads still have to match the pinned hashes.
download_godot_release() {
  curl -fsSL --retry 4 --retry-all-errors --connect-timeout 15 --retry-max-time 480 "$1" -o "$2"
}
download_godot_release "${release}_linux.$arch.zip" editor.zip
download_godot_release "${release}_export_templates.tpz" templates.zip
sha256sum -c <<SUMS
$editor_sha  editor.zip
$templates_sha  templates.zip
SUMS

unzip -q editor.zip
install -Dm755 "Godot_v$version-stable_linux.$arch" "$bin_dir/godot"
dest="${XDG_DATA_HOME:-$HOME/.local/share}/godot/export_templates/$version.stable"
mkdir -p "$dest"
unzip -qjo templates.zip 'templates/web*.zip' 'templates/version.txt' -d "$dest"
