#!/bin/sh
# Pretty URL for the fondasi (Go) installer.
# The canonical, versioned script lives in the repo:
#   https://github.com/maulanashalihin/fondasi/blob/main/install.sh
# This pointer tracks main (which stays shippable: full CI on every push).
set -eu
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
curl -fsSL --retry 3 -o "$tmp" https://raw.githubusercontent.com/maulanashalihin/fondasi/main/install.sh
sh "$tmp" "$@"
