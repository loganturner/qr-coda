# Format guarantee costs (Katamari, 2026-12-18)

Measures what SPEC section 4 guarantees cost in compressed player bytes.

    python3 dump.py ../../encoders/mod-to-qr/scripts ../../nonfree/test-songs/katamari.xm kat.json
    TEXTONLY=1 OUT=kat node enc2.js kat.json            # player as built: 1,040 B
    # all.json = kat.json with arps, vib, glide, interp set true
    TEXTONLY=1 OUT=all node enc2.js all.json            # every feature: 1,082 B
    STRIP=1 TEXTONLY=1 OUT=all-strip node enc2.js all.json   # song literals removed: 977 B

enc2.js is encode.js with two switches: TEXTONLY stops after the player text, STRIP swaps song literals for placeholders.
Not yet measured: the code that would read those settings from the song stream (estimated 90-150 B).
