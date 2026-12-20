#!/bin/sh
# usage: exp/run.sh name codec.cjs [transcribe args]   -> cost, render, similarity vs full.wav
D=/home/user/qr-coda/toolkit/nonfree/katamari-patterns; H=/home/user/qr-coda/toolkit/research/katamari-patterns; n=$1; c=$2; shift 2
python3 -I $H/exp/transcribe.py $D $D/work/$n.json "$@" 2>&1 | head -${LINES_:-1}
NO_RANGE=1 node $H/cost.cjs $D/work/$n.json $H/$c
[ -n "$NOREND" ] || { NO_RANGE=1 node $H/render.cjs $D/work/$n.json $D/work/$n.wav $H/$c && python3 $H/compare.py $D/full.wav $D/work/$n.wav --worst ${WORST:-3}; }
