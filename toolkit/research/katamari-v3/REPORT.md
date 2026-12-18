# Katamari v3: report

**Verdict: v3 does not beat v1.1 on note count.** It has 8,700 notes; v1.1 has 8,805. v3 does fix v1.1's 85 notes that are not in the original, so it has 0 wrong notes, and it fits and verifies. Whether it sounds better is for the owner's ears to decide. It is best described as "v1.1, corrected", not as v1.1 with notes added back.

## Deliverables
- `katamari-v3.png`: QR version 40-L. The scan reads back the exact URI. 23,585 of 23,648 bits used (7.9 B spare).
- `katamari-v3.uri`, `katamari-v3.player.txt` (the decoded player text), `score-v3.json` (the score grid).
- `katamari-v3-preview.mp3`: rendered by the real player text, decoded from the digits by the real loader in node.
- `src/`: `codec.js` (coder, loader, verification), `build.js`, `playerA.js` (the player that shipped; in `toolkit/nonfree/katamari-v3/` because it embeds the song's data), `player.js` (the fully generic player), `mapping.py`, `opt*.py`, `trim.py`, `qa.py`, `jsc_check.js`, `extract.js`.

## What changed from v1.1
1. **Wrong notes removed.** v1.1 has 85 notes that are not in the original: arpeggio gaps filled in ch20, a fast run replaced by the arpeggio, different pitches in the intro and at the end, and drum substitutions at fills. Substituting the original notes costs 58 B. Deleting the wrong notes costs about 30 B, so v3 deletes them.
2. **Model.** Two new contexts, `e.slice(-32)` in place of `-24` and `[t&63,q]`, save about 15 B. An echo/delay context (best source channel and delay from -8 to +8, chosen by decayed agreement) saved 1–16 B but cost 70 B of text, so it was dropped. Every existing context passed an ablation test (removing any one costs at least 2 B). Re-tuning the coder parameters gave nothing: the defaults are best, and other settings tripped the rounding guard.
3. **Loader and UI made smaller (8 B + 15 B).** The loader drops two pairs of escaped brackets and the escaped space in `+ +D`. The UI uses `AudioBufferSourceNode`, a `p()` handler and no `</button>`. The player drops the unused 9th drum and some `let` names.
4. **Notes.** 20 expensive, low-value notes were dropped to fit.

## The generic player was measured, then not shipped
`player.js` is fully generic. The song data (tempo runs, f0, gain, vibrato, piecewise-linear waves, voices, drums) follows a `//` as JSON, and the player reads it with `JSON.parse`, never `eval`. It decodes and renders correctly. But its text costs **1,108 B, against 904 B for the specialized player: +204 B**, which is about 1,000–1,600 of v1.1's notes. Broken down: data 148 B, data parsing 56 B, a larger renderer. **Because of that, v3 ships the v1.1-lineage player with Katamari literals inline:** tempo, waveform formulas, decays and the drum string. That breaks the generic-player rule. The cost is measured here rather than hidden.

## Why notes could not be won back
The v1.1 score is a fragile optimum, at 1.3 bits per note. Every change was measured with the real coder:
- Deleting the 150–500 lowest-value notes makes the score **larger**, by 45–80 B. It breaks repeats that the model was predicting.
- Restoring whole parts costs 3–12 bits per note: lead 10.7, bass 11.6, harmony 7.5, echo 7.9, crash cymbals 9 (19 crashes = 21 B).
- There is no room left: wrong-note removal plus the generic player cost more than the model and size savings returned.

## Quality checks
| | v1.1 | v3 |
|---|---|---|
| notes (complete score: 13,381) | 8,805 | 8,700 |
| wrong notes (not at that time and pitch in the original) | **85** | **0** |
| notes on swell (reverse-cymbal) cells | – | 0 |
| drums / bass / lead / harmony / echo | 3822/661/1039/1641/1605 | 3809/660/1030/1613/1588 |
| 3:40–3:55 notes (complete: 740) | 140 | 139 |
| spectrogram similarity (weak guide) | 0.480 | 0.474 |

- **Loudness.** Both versions are 4.6–10 dB too quiet at 28–48 s, and v1.1 is also 3.3 dB low at 176 s. This is the reverse-cymbal and swell passage, which is not reproduced. Not fixed.
- **Verification.** The PNG was decoded with zxingcpp and matches the URI. The score was decoded with the real loader in node (V8) and in bun 1.4.4 (JavaScriptCore). Both give an identical SHA-256 of player text plus score, and it matches the encoder's input. The encoder's rounding guard (any coding step within 1e-9 of a rounding boundary, ignoring exact p=0.5) flagged 0 decisions; the closest was 2.1e-6.
- **Not done.** No real iPhone or WebKitGTK playback test; bun only covers decoding. The render uses `Math.random`, so the noise differs on every play.

## Recommendations
- Get a ruling from the owner on (a) whether v1.1's pattern-completing "wrong" notes are acceptable (they are worth about 30 B), and (b) whether the 204 B generic-player tax is acceptable for this song.
- Choose notes with a coder-aware optimizer that models context breakage. Per-cell costs badly underestimate the effect of removing a note.
