# Browser paste tests

Each file is one line of text to paste into a browser's address bar. Expected result: the page shows how many codes it found and their digit counts.

- `paste-one.txt`: one code, the size of a full v40 code (6,589 characters). Expect `1 codes: 6250 digits` and `headers OK`.
- `paste-joined.txt`: three such codes joined with line breaks (19,769 characters). Expect `3 codes: 6250, 6250, 6250 digits` and `headers OK`. If it shows 1 code, the browser kept only the first. If it doesn't open at all, the browser rejected the long URL.

These are test pages only; they play no music. In the iOS Simulator, copy the file's contents on the Mac, then paste into Safari's address bar inside the simulator (Edit > Paste, or Cmd-V).
