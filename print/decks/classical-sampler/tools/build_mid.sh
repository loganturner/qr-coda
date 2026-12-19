#!/bin/bash
# Compiles one Mutopia Project LilyPond score to MIDI inside a bubblewrap sandbox (no network,
# read-only filesystem except its own work and output folders). LilyPond removed its -dsafe mode
# in 2.23.12, so the sandbox is what makes compiling downloaded .ly files reasonable.
#
#   tools/build_mid.sh <mutopia-checkout>/ftp <work-dir> <name> <relative/path/main.ly> [unfold]
#
# "unfold" adds \unfoldRepeats to the score so the MIDI plays repeats as written.
# Needs lilypond (2.24 used here), convert-ly and bwrap.
set -e
src=$1; work=$2; name=$3; main=$4
d=$work/ly/$name; o=$work/mid/$name; mkdir -p "$d" "$o"
cp -r "$src/$(dirname "$main")/." "$d/"
for f in "$d"/*.ly; do convert-ly -e "$f" 2>/dev/null || true; done
[ "$5" = unfold ] && sed -i 's/^\\score {/\\score { \\unfoldRepeats/' "$d/$(basename "$main")"
timeout 300 bwrap --ro-bind / / --tmpfs /tmp --bind "$d" "$d" --bind "$o" "$o" --dev /dev --proc /proc \
  --unshare-all --die-with-parent --setenv HOME /tmp \
  lilypond -dno-print-pages -s -I "$d" -o "$o/$name" "$d/$(basename "$main")" > "$o/log.txt" 2>&1
ls "$o"/*.mid*
