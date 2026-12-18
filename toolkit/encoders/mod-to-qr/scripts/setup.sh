#!/bin/sh
# Installs what the tool needs. openmpt123 and ffmpeg are optional (reference comparison and MP3 previews).
command -v openmpt123 >/dev/null || (apt-get install -y openmpt123 || (apt-get update && apt-get install -y openmpt123)) >/dev/null 2>&1
python3 -c "import numpy,scipy,segno,zxingcpp,PIL" 2>/dev/null || pip install --break-system-packages -q numpy scipy segno zxing-cpp pillow
for t in node g++ openmpt123 ffmpeg; do command -v $t >/dev/null && echo "ok      $t" || echo "MISSING $t"; done
python3 -c "import numpy,scipy,segno,zxingcpp,PIL;print('ok      python packages')"
