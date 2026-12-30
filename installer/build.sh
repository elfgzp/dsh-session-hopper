#!/bin/sh
# Repackage the reviewed host and client from the same checkout.
set -eu
cd "$(dirname "$0")/.."
mkdir -p installer/distribution
(
  cd packages/plugin
  npm pack --silent --ignore-scripts --pack-destination ../../installer/distribution
)
(
  cd installer/distribution
  file=dsh-session-hopper-0.9.1-setup.1.tgz
  if command -v sha256sum >/dev/null; then
    sha256sum "$file" > SHA256SUMS
  else
    shasum -a 256 "$file" > SHA256SUMS
  fi
)
node installer/scripts/build-standalone.mjs
