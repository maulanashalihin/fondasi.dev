#!/bin/sh
# fondasi installer — downloads the prebuilt `fondasi` CLI and runs setup.
#
#   curl -fsSL https://fondasi.dev/install.sh | sh
#   curl -fsSL https://fondasi.dev/install.sh | sh -s -- --rust --dry-run
#
# Selection (forwarded to `fondasi setup`):
#   --go / --rust / --blood / --all (default: all)
#   --dry-run    print the plan without changing anything
#   --help       usage
#
# Environment:
#   FONDASI_VERSION  CLI version to install, e.g. 0.1.0 (default: latest cli-v*)
#   FONDASI_REF / FONDASI_GO_VERSION  passed through to `fondasi setup`
#
# Native Windows: use install.ps1 instead —
#   powershell -ExecutionPolicy Bypass -c "irm https://fondasi.dev/install.ps1 | iex"
set -eu

REPO="${FONDASI_REPO:-maulanashalihin/fondasi-cli}"
VERSION="${FONDASI_VERSION:-latest}"

say() { printf 'fondasi-install: %s\n' "$*" >&2; }
die() { say "error: $*"; exit 1; }

usage() {
  cat <<'USAGE'
usage: install.sh [--go|--rust|--blood|--all] [--dry-run] [--help]
  --go / --rust / --blood / --all  which stack(s) to set up (default: all)
  --dry-run              print the plan without changing anything
environment: FONDASI_VERSION (default: latest cli-v* release)
USAGE
}

SETUP_ARGS=""
DRY_RUN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --go|--rust|--blood|--all) SETUP_ARGS="$SETUP_ARGS $1"; shift ;;
    --dry-run) DRY_RUN=1; SETUP_ARGS="$SETUP_ARGS $1"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64|Darwin-aarch64) TARGET=aarch64-apple-darwin ;;
  Darwin-x86_64|Darwin-amd64) TARGET=x86_64-apple-darwin ;;
  Linux-x86_64|Linux-amd64) TARGET=x86_64-unknown-linux-gnu ;;
  Linux-arm64|Linux-aarch64) TARGET=aarch64-unknown-linux-gnu ;;
  MINGW*|MSYS*|CYGWIN*|Windows*)
    die "native Windows is not supported by install.sh — use install.ps1 instead: powershell -ExecutionPolicy Bypass -c \"irm https://fondasi.dev/install.ps1 | iex\" (or run this inside WSL2)"
    ;;
  *) die "no prebuilt fondasi for $(uname -s) $(uname -m): build from source (fondasi.dev/cli)" ;;
esac

need() { command -v "$1" >/dev/null 2>&1 || die "$1 is required"; }
need curl
need tar

if [ "$VERSION" = "latest" ]; then
  say "resolving latest cli-v* release"
  TAG=$(curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=30" \
    | grep -o '"tag_name": *"cli-v[^"]*"' | head -n 1 | cut -d'"' -f4)
  [ -n "$TAG" ] || die "could not resolve latest release (set FONDASI_VERSION=x.y.z)"
else
  case "$VERSION" in
    cli-v*) TAG="$VERSION" ;;
    v*) TAG="cli-$VERSION" ;;
    *) TAG="cli-v$VERSION" ;;
  esac
fi

ASSET="fondasi-$TARGET.tar.gz"
BASE="https://github.com/$REPO/releases/download/$TAG"

umask 077
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

say "installing fondasi $TAG for $TARGET"
curl -fsSL --retry 3 -o "$STAGE/SHA256SUMS.txt" "$BASE/SHA256SUMS.txt" \
  || die "could not download $BASE/SHA256SUMS.txt"
curl -fsSL --retry 3 -o "$STAGE/$ASSET" "$BASE/$ASSET" \
  || die "could not download $BASE/$ASSET"

if command -v sha256sum >/dev/null 2>&1; then
  sha256() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
  sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
  die "sha256sum or shasum is required to verify the download"
fi

expected=$(awk -v f="$ASSET" '{ n = $2; sub(/^\*/, "", n); if (n == f) { print tolower($1); exit } }' "$STAGE/SHA256SUMS.txt")
[ -n "$expected" ] || die "SHA256SUMS.txt does not list $ASSET"
actual=$(sha256 "$STAGE/$ASSET" | tr 'A-F' 'a-f')
if [ "$expected" != "$actual" ]; then
  die "SHA-256 MISMATCH for $ASSET (expected $expected, got $actual) — nothing installed"
fi
say "SHA-256 verified"

mkdir -p "$STAGE/unpacked"
tar -xzf "$STAGE/$ASSET" -C "$STAGE/unpacked" || die "could not unpack $ASSET"
[ -f "$STAGE/unpacked/fondasi" ] || die "$ASSET has no fondasi binary"
chmod 755 "$STAGE/unpacked/fondasi"

BIN_DIR="$HOME/.local/bin"
mkdir -p "$BIN_DIR"
mv -f "$STAGE/unpacked/fondasi" "$BIN_DIR/fondasi"

if ! "$BIN_DIR/fondasi" --version >/dev/null 2>&1; then
  die "installed binary does not run on this machine"
fi
say "installed $($BIN_DIR/fondasi --version) to $BIN_DIR/fondasi"

export PATH="$BIN_DIR:$PATH"
case "$SHELL" in
  *fish*) line="fish_add_path $BIN_DIR"; rc="~/.config/fish/config.fish" ;;
  *) line="export PATH=\"$BIN_DIR:\$PATH\""; rc="~/.zshrc or ~/.bashrc" ;;
esac
case ":${PATH:-}:" in
  *":$BIN_DIR:"*) : ;;
  *)
    say "add fondasi to your PATH for future shells ($rc):"
    say "  $line"
    ;;
esac

if [ "$DRY_RUN" = 1 ]; then
  say "dry run — would execute: fondasi setup$SETUP_ARGS"
  exit 0
fi

# Hand over: set up the requested stack(s) right away.
# shellcheck disable=SC2086
exec "$BIN_DIR/fondasi" setup $SETUP_ARGS
