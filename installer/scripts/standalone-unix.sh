hopper_node() (
  # All helpers, traps, and environment changes are local to this subshell.
  umask 077
  version=24.22.3
  usable_node() {
    case "$1:$2" in /*:/*) ;; *) return 1 ;; esac
    [ -f "$1" ] && [ -x "$1" ] && [ -f "$2" ] && [ -x "$2" ] || return 1
    "$1" -e '
      const [major, minor, patch] = process.versions.node.split(".").map(Number)
      const supported = major === 24 && (minor > 22 || minor === 22 && patch >= 3)
        || major > 26 || major === 26 && (minor > 13 || minor === 13 && patch >= 1)
      process.exit(supported ? 0 : 1)
    ' >/dev/null 2>&1 || return 1
    PATH="${1%/*}:$PATH" npm_config_update_notifier=false "$2" --version >/dev/null 2>&1
  }
  current=$(command -v node 2>/dev/null || :)
  npm=$(command -v npm 2>/dev/null || :)
  if usable_node "$current" "$npm"; then
    printf '%s\n' "$current"
    exit 0
  fi

  case "$(uname -s)-$(uname -m)" in
    Darwin-x86_64) platform=darwin-x64; sha=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7 ;;
    Darwin-arm64) platform=darwin-arm64; sha=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd ;;
    Linux-x86_64) platform=linux-x64; sha=061ec3e3062115705b56b51fa9cc330ab50d34b6969387d4e4b1a50c6809acc2 ;;
    Linux-aarch64|Linux-arm64) platform=linux-arm64; sha=261af2af250dfd7e9f25cf151d1b2713a0adf8f10a9ad116c4947f68627affe8 ;;
    *) echo 'Install a supported Node.js and npm for this platform first.' >&2; exit 1 ;;
  esac
  case "${HOME:-}" in /*) ;; *) echo 'An absolute HOME is required.' >&2; exit 1 ;; esac
  root="$HOME/.dsh-hopper-runtime"
  dist="node-v$version-$platform"
  target="$root/$dist"
  if [ -L "$root" ] || [ -L "$target" ]; then
    echo 'Unexpected link in the private Node.js directory.' >&2
    exit 1
  fi
  if [ -e "$target" ]; then
    if usable_node "$target/bin/node" "$target/bin/npm"; then
      printf '%s\n' "$target/bin/node"
      exit 0
    fi
    echo 'The existing private Node.js runtime is incomplete. It was left unchanged.' >&2
    exit 1
  fi

  for tool in curl tar mktemp; do
    command -v "$tool" >/dev/null 2>&1 || { echo "Missing installer dependency $tool" >&2; exit 1; }
  done
  if command -v sha256sum >/dev/null 2>&1; then
    set -- sha256sum
  elif command -v shasum >/dev/null 2>&1; then
    set -- shasum -a 256
  else
    echo 'Install sha256sum or shasum before downloading Node.js.' >&2
    exit 1
  fi
  mkdir -p "$root" || exit 1
  stage=$(mktemp -d "$root/.install.XXXXXXXX") || exit 1
  lock="$target.lock"
  held=no
  trap 'if [ "$held" = yes ]; then rmdir "$lock"; fi; rm -rf "$stage"' 0
  trap 'exit 1' HUP INT TERM
  echo "Installing a private Node.js $version runtime for $platform..." >&2
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --max-time 240 --retry 2 -o "$stage/runtime.tar.gz" \
    "https://nodejs.org/dist/v$version/$dist.tar.gz" || exit 1
  digest=$("$@" < "$stage/runtime.tar.gz") || exit 1
  if [ "${digest%% *}" != "$sha" ]; then
    echo 'Node.js archive checksum mismatch. Installation stopped.' >&2
    exit 1
  fi
  tar -xzf "$stage/runtime.tar.gz" -C "$stage" >&2 || exit 1
  if ! usable_node "$stage/$dist/bin/node" "$stage/$dist/bin/npm"; then
    echo 'Downloaded Node.js or npm cannot run on this system.' >&2
    exit 1
  fi

  # Publish the verified tree in one rename on the same filesystem.
  mkdir "$lock" || { echo 'Another installer may be active. Retry later.' >&2; exit 1; }
  held=yes
  if [ -e "$target" ] || [ -L "$target" ]; then
    echo 'The private runtime directory changed. Retry the installation.' >&2
    exit 1
  fi
  mv "$stage/$dist" "$target" || exit 1
  printf '%s\n' "$target/bin/node"
)
