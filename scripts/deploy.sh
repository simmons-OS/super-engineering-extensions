#!/bin/sh
# Copies one extension's runtime files into an installed extension folder,
# on this Mac or on another one over SSH.
#
#   scripts/deploy.sh [--dry-run] EXTENSION [TARGET]
#
# EXTENSION is a folder in this repo, such as music. TARGET is a local path
# or host:path (path relative to the remote home). Without one it defaults to
# ~/.super.engineering/extensions/EXTENSION.
#
# Ships extension.json and the top-level .ts, .json, .png, and .svg files.
# Leaves everything else in the target alone, including dot-folders such as
# caches, except old module files: a .ts or .bak file the repo no longer has
# is deleted. Before writing anything it checks that the folder is named
# after the extension and doesn't already hold a different one.
set -eu

usage() { sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

dry_run=""
if [ "${1:-}" = "--dry-run" ] || [ "${1:-}" = "-n" ]; then
  dry_run=1
  shift
fi
case "${1:-}" in "" | -h | --help) usage ;; esac
[ "$#" -le 2 ] || usage

repo="$(cd "$(dirname "$0")/.." && pwd)"
src="$repo/${1%/}"
[ -f "$src/extension.json" ] || { echo "deploy: no extension.json in $src" >&2; exit 1; }

# The extension id, which is also the name its install folder must have.
id="$(sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$src/extension.json" | head -n 1)"
[ -n "$id" ] || { echo "deploy: no id in $src/extension.json" >&2; exit 1; }

target="${2:-$HOME/.super.engineering/extensions/$id}"

# host:path is remote unless it starts like a local path.
case "$target" in
  /* | ./* | ../* | "~"*) host="" dir="$target" ;;
  *:*) host="${target%%:*}" dir="${target#*:}" ;;
  *) host="" dir="$target" ;;
esac
dir="${dir%/}"

if [ "$(basename "${dir:-/}")" != "$id" ]; then
  echo "deploy: target folder must be named '$id' (got '${dir:-<empty>}')" >&2
  exit 1
fi

cd "$src"

# Every file except main.ts and extension.json goes first: each write reloads
# the extension, and a new main.ts must not load before the modules it
# imports are there.
first=""
for f in *.ts *.json *.png *.svg; do
  [ -f "$f" ] || continue
  case "$f" in main.ts | extension.json) ;; *) first="$first $f" ;; esac
done
last="main.ts extension.json"
keep="$first $last"

# Runs a shell script (from stdin) in the target's environment.
on_target() {
  if [ -n "$host" ]; then
    # ssh joins its arguments into one remote command line, so quote them.
    quoted=""
    for arg in "$@"; do
      quoted="$quoted '$(printf '%s' "$arg" | sed "s/'/'\\\\''/g")'"
    done
    ssh "$host" "sh -s --$quoted"
  else
    sh -s -- "$@"
  fi
}

# Prints "installed" when the folder already holds this extension. Only then
# are old files pruned below; a fresh folder has nothing stale.
installed="$(on_target "$dir" "$dry_run" "$id" <<'SCRIPT'
dir=$1 id=$3
if [ -f "$dir/extension.json" ]; then
  if ! grep -Eq "\"id\"[[:space:]]*:[[:space:]]*\"$id\"" "$dir/extension.json"; then
    echo "deploy: $dir holds a different extension; not touching it" >&2
    exit 1
  fi
  echo installed
fi
[ -n "$2" ] || mkdir -p "$dir"
SCRIPT
)"

if [ -n "$host" ]; then dest="$host:$dir/"; else dest="$dir/"; fi
# -t keeps modification times, so unchanged files are skipped on the next run
# and don't trigger a reload.
rsync_flags="-tpv"
[ -z "$dry_run" ] || rsync_flags="$rsync_flags -n"
# shellcheck disable=SC2086 # the file lists are meant to split
[ -z "$first" ] || rsync $rsync_flags $first "$dest"
# shellcheck disable=SC2086
rsync $rsync_flags $last "$dest"

if [ "$installed" = "installed" ]; then
  # shellcheck disable=SC2086
  on_target "$dir" "$dry_run" $keep <<'SCRIPT'
dir=$1 dry_run=$2
shift 2
[ -d "$dir" ] || exit 0
cd "$dir"
for f in *.ts *.bak; do
  [ -f "$f" ] || continue
  case " $* " in *" $f "*) continue ;; esac
  if [ -n "$dry_run" ]; then echo "would remove $f"; else rm -f -- "$f" && echo "removed $f"; fi
done
SCRIPT
fi

echo "deployed $id to $target${dry_run:+ (dry run)}"
