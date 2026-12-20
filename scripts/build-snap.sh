#!/usr/bin/env bash
# Lokalni build snap-a za testiranje (ne objavljuje ništa na Snap Store).
# Potrebno: snapcraft i LXD (vidi docs/SNAP.md).
set -euo pipefail
cd "$(dirname "$0")/.."

export PATH="$PATH:/snap/bin"
command -v snapcraft >/dev/null || { echo "snapcraft nije instaliran: sudo snap install snapcraft --classic"; exit 1; }

version=$(node -p "require('./package.json').version")
yaml_version=$(sed -n "s/^version: '\(.*\)'.*/\1/p" snap/snapcraft.yaml)
[ "$version" = "$yaml_version" ] || { echo "Verzija u snap/snapcraft.yaml ($yaml_version) nije ista kao u package.json ($version)"; exit 1; }

rm -rf dist/linux-unpacked
npm run dist:dir
snapcraft pack

snap_file=$(ls -t veggix-home_*.snap | head -1)
echo
echo "Gotovo: $snap_file"
echo "Instalacija za test:  sudo snap install --dangerous ./$snap_file"
echo "Pokretanje:           veggix-home"
