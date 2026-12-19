#!/bin/sh
# Rebuild optimize.wasm from optimize.cpp with wasi-sdk (https://github.com/WebAssembly/wasi-sdk, tested with 25.0).
#   WASI_SDK=/path/to/wasi-sdk ./build-wasm.sh
set -e; cd "$(dirname "$0")"
"${WASI_SDK:?set WASI_SDK to the wasi-sdk folder}/bin/clang++" --target=wasm32-wasip1 -O3 -ffast-math -msimd128 -fno-exceptions -flto \
  -Wl,--strip-all -o optimize.wasm optimize.cpp
