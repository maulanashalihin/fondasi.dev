#!/bin/sh
# fondasi — one installer for fondasi Go and Rust projects.
#
#   curl -fsSL https://fondasi.dev/install.sh | sh
#
# Installs the `fondasi` command, then sets your machine up.
# Selection (default: both stacks):
#   --go / --rust / --all    which stack(s) to set up
#   --dry-run                print what would happen, change nothing
#   --help                   usage
#
# Environment:
#   FONDASI_REF          git ref for fondasi-new (default: main, tags OK)
#   FONDASI_GO_VERSION   Go version to install (default: latest stable)
#
# Native Windows is not supported: run this inside WSL2 instead.
#
# NOTE: this file is the source of truth (served as-is from fondasi.dev).
# Per-product standalone installers also exist in their repos.
set -eu

STACK="all"
DRY_RUN=0
FONDASI_VERSION="0.1.0"

if [ -t 2 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != "dumb" ]; then
  _ESC=$(printf '\033')
  _BOLD="$_ESC[1m" _DIM="$_ESC[2m" _RED="$_ESC[31m" _GREEN="$_ESC[32m"
  _YELLOW="$_ESC[33m" _CYAN="$_ESC[36m" _RESET="$_ESC[0m"
else
  _BOLD="" _DIM="" _RED="" _GREEN="" _YELLOW="" _CYAN="" _RESET=""
fi

say() { printf '%s%s%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$*" >&2; }
die() { printf '%s%s%s %serror:%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_RED" "$_RESET" "$*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
usage: install.sh [--go|--rust|--all] [--dry-run] [--help]
  --go / --rust / --all  which stack(s) to set up (default: all)
  --dry-run              print the plan without changing anything
environment: FONDASI_REF, FONDASI_GO_VERSION
After install, use: fondasi setup|new|doctor ( try: fondasi --help )
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --go) STACK=go; shift ;;
    --rust) STACK=rust; shift ;;
    --all) STACK=all; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
done

case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    die "native Windows is not supported — use WSL2 instead (one-time setup in PowerShell): wsl --install -d Ubuntu // then: wsl -e sh -c \"curl -fsSL https://fondasi.dev/install.sh | sh\""
    ;;
esac

command -v curl >/dev/null 2>&1 || die "curl is required"

# Install the `fondasi` CLI, then hand over to it.
BIN_DIR="$HOME/.local/bin"
CLI="$BIN_DIR/fondasi"
mkdir -p "$BIN_DIR"

if [ "$DRY_RUN" = 1 ]; then
  say "dry run — would write $CLI then run: fondasi setup --$STACK"
  exit 0
fi

# The CLI is embedded below so there is no second download.
cat > "$CLI" <<'CLI_EOF'
#!/bin/sh
# fondasi CLI — set up and scaffold fondasi Go/Rust projects.
# Installed from https://fondasi.dev/install.sh (FONDASI_VERSION="0.1.0").
set -eu

GO_MIN="1.26"
RUST_MIN="1.85"
FONDASI_VERSION="0.1.0"

if [ -t 2 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != "dumb" ]; then
  _ESC=$(printf '\033')
  _BOLD="$_ESC[1m" _DIM="$_ESC[2m" _RED="$_ESC[31m" _GREEN="$_ESC[32m"
  _YELLOW="$_ESC[33m" _CYAN="$_ESC[36m" _RESET="$_ESC[0m"
else
  _BOLD="" _DIM="" _RED="" _GREEN="" _YELLOW="" _CYAN="" _RESET=""
fi

say() { printf '%s%s%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$*" >&2; }
ok() { printf '%s%s%s   %s[ok]%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_GREEN" "$_RESET" "$*" >&2; }
busy() { printf '%s%s%s   %s[..]%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_YELLOW" "$_RESET" "$*" >&2; }
miss() { printf '%s%s%s   %s[MISS]%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_RED" "$_RESET" "$*" >&2; }
skip() { printf '%s%s%s   %s[--]%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_DIM" "$_RESET" "$*" >&2; }
die() { printf '%s%s%s %serror:%s %s\n' "$_GREEN" "fondasi:" "$_RESET" "$_RED" "$_RESET" "$*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
usage: fondasi <command> [options]
  setup [--go|--rust|--all] [--dry-run]  install prerequisites + scaffolders
  new <go|rust> [name...]                scaffold a new app (runs the product scaffolder)
  doctor                                 check every tool, report status
  version                                print version
environment: FONDASI_REF (fondasi-new git ref, default main),
             FONDASI_GO_VERSION (default: latest stable)
USAGE
}

ver_num() {
  _major=$(echo "$1" | cut -d. -f1)
  _minor=$(echo "$1" | cut -d. -f2)
  echo $((_major * 1000 + _minor))
}

go_ver() {
  go version 2>/dev/null | cut -d' ' -f3 | sed 's/^go//' | cut -d. -f1,2
}

install_go() {
  _ver=$1 _goos=$2 _goarch=$3
  _tarball="go$_ver.$_goos-$_goarch.tar.gz"
  curl -fsSL --retry 3 -o /tmp/"$_tarball" "https://go.dev/dl/$_tarball" &&
    rm -rf "$HOME/go" && tar -C "$HOME" -xzf /tmp/"$_tarball" && rm -f /tmp/"$_tarball"
  export PATH="$HOME/go/bin:$PATH"
}

setup_go() {
  case "$(uname -s)" in
    Darwin) _goos=darwin ;;
    Linux) _goos=linux ;;
    *) die "no prebuilt Go for $(uname -s): install from https://go.dev/dl" ;;
  esac
  case "$(uname -m)" in
    arm64|aarch64) _goarch=arm64 ;;
    x86_64|amd64) _goarch=amd64 ;;
    *) die "no prebuilt Go for $(uname -m): install from https://go.dev/dl" ;;
  esac
  if command -v go >/dev/null 2>&1; then
    _have=$(go_ver)
    [ -n "$_have" ] || die "go is on PATH but not runnable — reinstall it (https://go.dev/dl), then re-run"
    if [ "$(ver_num "$_have")" -ge "$(ver_num "$GO_MIN")" ]; then
      ok "Go $_have (needs >= $GO_MIN)"
      return 0
    fi
    case "$(command -v go)" in
      "$HOME"/go/bin/*)
        busy "Go $_have is older than $GO_MIN — upgrading in \$HOME/go"
        ;;
      *)
        die "Go $_have is older than $GO_MIN — upgrade it (https://go.dev/dl), then re-run"
        ;;
    esac
  else
    busy "installing Go into \$HOME/go (no sudo, no system paths touched)"
  fi
  _want="${FONDASI_GO_VERSION:-latest}"
  if [ "$_want" = "latest" ]; then
    busy "resolving latest stable Go"
    _want="$(curl -fsSL https://go.dev/VERSION?text | sed 's/^go//')"
    [ -n "$_want" ] || die "could not resolve latest Go version"
  fi
  install_go "$_want" "$_goos" "$_goarch"
  ok "Go $(go_ver) ($(command -v go))"
}

setup_rust() {
  _ref="${FONDASI_REF:-main}"
  if command -v cargo >/dev/null 2>&1; then
    if ! _ver_full=$(cargo --version 2>/dev/null); then
      die "cargo is on PATH but not runnable (rustup misconfigured?) — fix with: rustup default stable"
    fi
    _have=$(echo "$_ver_full" | cut -d' ' -f2 | cut -d. -f1,2)
    if [ "$(ver_num "$_have")" -ge "$(ver_num "$RUST_MIN")" ]; then
      ok "Rust $_have (needs >= $RUST_MIN)"
    else
      busy "Rust $_have is older than $RUST_MIN — updating via rustup"
      command -v rustup >/dev/null 2>&1 || die "rustup not found; update Rust manually (https://rustup.rs), then re-run"
      rustup update stable
    fi
  else
    busy "installing Rust via rustup (one time, takes a few minutes)"
    curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable
    # shellcheck disable=SC1091
    . "$HOME/.cargo/env"
    ok "Rust $(cargo --version | cut -d' ' -f2)"
  fi
  if command -v just >/dev/null 2>&1; then
    ok "just $(just --version | cut -d' ' -f2)"
  elif command -v brew >/dev/null 2>&1; then
    busy "installing just via Homebrew"
    brew install just
    ok "just installed"
  else
    busy "installing just via cargo (takes about a minute)"
    cargo install just --locked
    ok "just installed"
  fi
  if command -v fondasi-new >/dev/null 2>&1; then
    busy "refreshing fondasi-new from maulanashalihin/fondasi-rust@$_ref (recompiles, takes a few minutes)"
  else
    busy "installing fondasi-new from maulanashalihin/fondasi-rust@$_ref (compiles once, takes a few minutes)"
  fi
  # NOTE: no --rev for the default branch — cargo resolves HEAD itself.
  # (--rev <branch> can fail against cargo's cached git checkout.)
  if [ "$_ref" = "main" ]; then
    cargo install --force --git "https://github.com/maulanashalihin/fondasi-rust" fondasi-new
  else
    cargo install --force --git "https://github.com/maulanashalihin/fondasi-rust" --rev "$_ref" fondasi-new
  fi
  ok "fondasi-new $(fondasi-new --version 2>/dev/null || echo installed)"
}

cmd_setup() {
  _stack="all" _dry=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --go) _stack=go; shift ;;
      --rust) _stack=rust; shift ;;
      --all) _stack=all; shift ;;
      --dry-run) _dry=1; shift ;;
      -h|--help) say "usage: fondasi setup [--go|--rust|--all] [--dry-run]"; exit 0 ;;
      *) die "unknown setup argument: $1 (try: fondasi --help)" ;;
    esac
  done
  if [ "$_dry" = 1 ]; then
    say "dry run — stack: $_stack (nothing will be installed)"
    exit 0
  fi
  command -v git >/dev/null 2>&1 || die "git is required (https://git-scm.com/downloads)"
  say "${_BOLD}setting up your machine — ${_stack} stack(s)${_RESET}"
  case "$_stack" in
    go|all)
      setup_go
      if command -v make >/dev/null 2>&1 || command -v gmake >/dev/null 2>&1; then
        ok "make (optional, present)"
      else
        say "note: make not found (optional) — inside your Go app run 'go run ./scripts/dev <cmd>' instead"
      fi
      ;;
  esac
  case "$_stack" in
    rust|all)
      setup_rust
      case ":${PATH:-}:" in
        *":$HOME/.cargo/bin:"*) ;;
        *)
          say "one PATH tweak for future shells (e.g. in ~/.zshrc):"
          say '  export PATH="$HOME/.cargo/bin:$PATH"'
          ;;
      esac
      ;;
  esac
  say ""
  say "${_GREEN}${_BOLD}You're all set!${_RESET} Scaffold an app:"
  case "$_stack" in
    go) say "  ${_CYAN}fondasi new go my-app${_RESET}" ;;
    rust) say "  ${_CYAN}fondasi new rust my-app${_RESET}" ;;
    all)
      say "  ${_CYAN}fondasi new go my-app${_RESET}      ${_DIM}# Go${_RESET}"
      say "  ${_CYAN}fondasi new rust my-app${_RESET}    ${_DIM}# Rust${_RESET}"
      ;;
  esac
}

cmd_new() {
  _type=${1:-}
  if [ -z "$_type" ]; then
    if [ -r /dev/tty ]; then
      printf 'fondasi: new app — pick a stack [go/rust]: ' >&2
      read -r _type 2>/dev/null </dev/tty || _type=""
    fi
    [ -n "$_type" ] || die "usage: fondasi new <go|rust> [name...]"
  fi
  shift
  # After a successful scaffold, point beginners at the most comfortable
  # workflow: let the AI agent run the dev server.
  new_tip() { # new_tip DEVCMD PORT [scaffolder args...]
    _devcmd=$1 _port=$2; shift 2
    case "${1:-}" in ""|--*) _dir="my-app" ;; *) _dir="$1" ;; esac
    say ""
    say "${_GREEN}${_BOLD}Done!${_RESET} Your app is in ${_CYAN}./$_dir${_RESET}."
    say "Most comfortable way to develop: open this folder in your AI agent"
    say "and say ${_CYAN}\"run the dev server\"${_RESET} — it starts the server, runs the"
    say "tests, and gives you the URL. You just describe features in words."
    say "Prefer the terminal? ${_CYAN}cd $_dir && $_devcmd${_RESET}   ${_DIM}# -> http://localhost:$_port${_RESET}"
  }
  case "$_type" in
    go|golang)
      command -v go >/dev/null 2>&1 || die "Go not found — run: fondasi setup --go"
      if go run github.com/maulanashalihin/fondasi/scripts/new@latest "$@"; then
        new_tip "make dev" "8080" "$@"
      else
        die "scaffolder failed — fix the error above and try again"
      fi
      ;;
    rust)
      command -v fondasi-new >/dev/null 2>&1 || die "fondasi-new not found — run: fondasi setup --rust"
      if fondasi-new "$@"; then
        new_tip "just dev" "8081" "$@"
      else
        die "scaffolder failed — fix the error above and try again"
      fi
      ;;
    *) die "unknown stack: $_type (use go or rust)" ;;
  esac
}

cmd_doctor() {
  say "tool status:"
  if command -v go >/dev/null 2>&1 && _v=$(go version 2>/dev/null); then ok "go $(echo "$_v" | cut -d' ' -f3)"; else miss "go (fondasi setup --go)"; fi
  if command -v cargo >/dev/null 2>&1 && _v=$(cargo --version 2>/dev/null); then ok "rust $(echo "$_v" | cut -d' ' -f2)"; else miss "rust (fondasi setup --rust)"; fi
  if command -v just >/dev/null 2>&1 && _v=$(just --version 2>/dev/null); then ok "just $(echo "$_v" | cut -d' ' -f2)"; else miss "just (comes with fondasi setup --rust)"; fi
  if command -v fondasi-new >/dev/null 2>&1; then ok "fondasi-new (rust scaffolder)"; else miss "fondasi-new (fondasi setup --rust)"; fi
  if command -v git >/dev/null 2>&1 && _v=$(git --version 2>/dev/null); then ok "git $(echo "$_v" | cut -d' ' -f3)"; else miss "git"; fi
  if command -v make >/dev/null 2>&1; then ok "make (optional, present)"; else skip "make (optional, missing)"; fi
}

_cmd=${1:-}
case "$_cmd" in
  setup) shift; cmd_setup "$@" ;;
  new) shift; cmd_new "$@" ;;
  doctor) cmd_doctor ;;
  version|--version|-V) say "$FONDASI_VERSION" ;;
  ''|-h|--help|help) usage ;;
  *) die "unknown command: $_cmd (try: fondasi --help)" ;;
esac
CLI_EOF
chmod +x "$CLI"

export PATH="$BIN_DIR:$PATH"

if ! command -v fondasi >/dev/null 2>&1; then
  die "install failed: $CLI not runnable"
fi

say "installed fondasi $FONDASI_VERSION to $CLI"
case "$SHELL" in
  *fish*) _rc="~/.config/fish/config.fish"; _line="fish_add_path $BIN_DIR" ;;
  *) _rc="~/.zshrc or ~/.bashrc"; _line="export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
if [ -z "${FONDASI_QUIET_PATH:-}" ]; then
  say "make sure $BIN_DIR is on your PATH for future shells ($_rc):"
  say "  $_line"
fi

# Hand over: set up the requested stack(s) right away.
if [ "$DRY_RUN" = 1 ]; then
  exec fondasi setup "--$STACK" --dry-run
else
  exec fondasi setup "--$STACK"
fi
