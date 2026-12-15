#!/bin/sh
# Copies the extension's runtime files into an installed extension folder,
# on this Mac or on another one over SSH.
#
#   scripts/deploy.sh [--dry-run] [TARGET]
#
# TARGET is a local path or host:path (path relative to the remote home).
# Without one, $MUSIC_EXTENSION_DIR is used, then
# ~/.super.engineering/extensions/music.
#
# Ships extension.json, tsconfig.json, airplay.png, and the top-level .ts
# files. Leaves everything else in the target alone, including .art/ (the
# cover cache), except old module files: a .ts or .bak file the repo no
# longer has is deleted. Before writing anything it checks that the folder is
# named music and doesn't already hold a different extension.
set -eu

dry_run=""
if [ "${1:-}" = "--dry-run" ] || [ "${1:-}" = "-n" ]; then
  dry_run=1
  shift
fi
if [ "$#" -gt 1 ] || [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
  exit 2
fi

target="${1:-${MUSIC_EXTENSION_DIR:-$HOME/.super.engineering/extensions/music}}"

# host:path is remote unless it starts like a local path.
case "$target" in
  /* | ./* | ../* | "~"*) host="" dir="$target" ;;
  *:*) host="${target%%:*}" dir="${target#*:}" ;;
  *) host="" dir="$target" ;;
esac
dir="${dir%/}"

# The folder name is the extension id, so anything else is the wrong folder.
if [ "$(basename "${dir:-/}")" != "music" ]; then
  echo "deploy: target folder must be named 'music' (got '${dir:-<empty>}')" >&2
  exit 1
fi

repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo"

# Every module except main.ts goes first, then main.ts and extension.json:
# each write reloads the extension, and the new main.ts must not load before
# the modules it imports are there.
modules=""
for f in *.ts; do
  [ "$f" = "main.ts" ] || modules="$modules $f"
done
first="$modules airplay.png tsconfig.json"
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
installed="$(on_target "$dir" "$dry_run" <<'EOF'
dir=$1
if [ -f "$dir/extension.json" ]; then
  if ! grep -Eq '"id"[[:space:]]*:[[:space:]]*"music"' "$dir/extension.json"; then
    echo "deploy: $dir holds a different extension; not touching it" >&2
    exit 1
  fi
  echo installed
fi
[ -n "$2" ] || mkdir -p "$dir"
EOF
)"

if [ -n "$host" ]; then dest="$host:$dir/"; else dest="$dir/"; fi
# -t keeps modification times, so unchanged files are skipped on the next run
# and don't trigger a reload.
rsync_flags="-tpv"
[ -z "$dry_run" ] || rsync_flags="$rsync_flags -n"
# shellcheck disable=SC2086 # the file lists are meant to split
rsync $rsync_flags $first "$dest"
# shellcheck disable=SC2086
rsync $rsync_flags $last "$dest"

if [ "$installed" != "installed" ]; then
  echo "deployed to $target${dry_run:+ (dry run)}"
  exit 0
fi

# shellcheck disable=SC2086
on_target "$dir" "$dry_run" $keep <<'EOF'
dir=$1 dry_run=$2
shift 2
[ -d "$dir" ] || exit 0
cd "$dir"
for f in *.ts *.bak; do
  [ -f "$f" ] || continue
  case " $* " in *" $f "*) continue ;; esac
  if [ -n "$dry_run" ]; then echo "would remove $f"; else rm -f -- "$f" && echo "removed $f"; fi
done
EOF

echo "deployed to $target${dry_run:+ (dry run)}"
