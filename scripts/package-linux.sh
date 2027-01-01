#!/usr/bin/env bash
# Builds the Linux desktop app and packs it as Xinema-linux-x86_64.tar.gz.
# Needs: Rust (stable), and WebKitGTK 4.1 development files:
#   Debian/Ubuntu: sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev
set -euo pipefail
cd "$(dirname "$0")/../desktop"
cargo build --release --locked
OUT=../dist/Xinema-linux-x86_64
rm -rf "$OUT" && mkdir -p "$OUT"
cp target/release/Xinema "$OUT/Xinema"
cp linux/xinema.desktop linux/xinema.png "$OUT/"
cp ../LICENSE ../NOTICE.md "$OUT/"
cp ../README.md "$OUT/README.md"
tar -C ../dist -czf ../dist/Xinema-linux-x86_64.tar.gz Xinema-linux-x86_64
echo "wrote dist/Xinema-linux-x86_64.tar.gz"
