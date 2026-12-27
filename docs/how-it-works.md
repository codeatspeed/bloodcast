# How it works

## Finding a secret nobody wrote down

A recording is a list of what was printed and when. Type a key, and the file holds one letter per line, often with color codes between them:

```text
[0.06, "o", "\u001b[31mA\u001b[0m"]
[0.07, "o", "\u001b[32mK\u001b[0m"]
[0.08, "o", "\u001b[31mI\u001b[0m"]
[0.09, "o", "\u001b[32mA\u001b[0m"]
```

No line contains `AKIA`, so a search of the file finds nothing. The screen shows it plainly.

So Bloodcast replays the recording into a terminal of its own, and remembers for every cell of the screen which bytes of which event put it there. After each event it reads the changed rows as text. When it recognizes a secret, it goes back to exactly those bytes and replaces them with `[REDACTED]`.

The screen alone isn't enough, because a key can scroll away within a single event. So a second pass reads the printed text, the window titles and the keystrokes in order. A third looks for the pieces of every secret found so far, such as the half-typed copies that a shell prints on each keystroke. Kitty, Ghostty, iTerm2 and others can send each key as a number, so those are turned back into letters before the search. Rows that wrap are joined first. The title, the command and the other fields of the header are searched too, and anything typed at a password prompt is hidden.

It recognizes a secret in four ways:

- **By how it starts.** `sk-ant-`, `ghp_`, `AKIA`, `xoxb-` and about 250 more. The list comes from [Betterleaks](https://github.com/betterleaks/betterleaks), the successor of Gitleaks.
- **By what is next to it.** `API_KEY=`, `--password`, `Authorization:`, `postgres://name:password@host`, or the name of one of 136 services before text that looks random.
- **By how it looks.** Long text that jumps between capitals, small letters and digits, as only machines write. Checksums stay.
- **By where it is.** Anything typed at a password prompt, and everything inside a private key.

If you ask, it also hides emails, IP addresses, cookies, commit hashes and your own words.

No list finds everything. We tried 711 example keys from the tests of [TruffleHog](https://github.com/trufflesecurity/trufflehog), a different project. After `SERVICE_API_KEY=`, 99% were hidden. Printed with nothing around them, 69% were. Most of the rest look exactly like a commit hash or an ID. In 13,071 lines of ordinary output, such as Git logs, package lists and code, it changed 14 that it should have left.

What it can miss:

- A secret that looks like a commit hash, an ID or a plain word, with nothing beside it that says so.
- Up to 7 letters of a secret that was only half typed.
- Data in event types that it doesn't know. It keeps those as they are.
- With the `tutorial` preset, everything, unless you add `--scrub`.

The code is in [core/scrub.blood](../core/scrub.blood).

## Cutting the waiting

A wait is a stretch in which the screen doesn't really change. That includes silence, and also spinners and progress dots, which print a lot and say little. Each preset sets how long a wait may be, and how fast to play the rest of it. Moments with an error or another marker keep their speed. If your recording has only silence to cut, asciinema's idle limit does the same job.

Only the times change. All the output stays, in order, so the result is still a normal recording.

## Jumping to any moment

To show minute 12, a player has to know everything printed before it. Bloodcast replays the whole recording once when it opens it, and keeps a copy of the screen every two seconds or so. A jump starts at the copy before that moment and replays only what is left. In a recording of 13 MB that takes 0.04 ms, or 0.09 ms in WebAssembly.

The terminal scrolls by moving a pointer. Its rows are a ring, so a new line at the bottom clears one row and copies none.

## Searching what was on the screen

While it replays, Bloodcast notes every line once it is finished, with its time. Search looks through those lines, so it finds text that came and went, and never matches color codes.

Each line has a 64-bit mask of the characters in it. A line that lacks a letter of your query is skipped with one comparison, before its text is read. The median search of 23,135 lines takes 0.05 ms. A query with few exact matches has to read most lines, and takes about 3 ms.

## Keeping it small

Blood comes with a complete terminal, [pkg/vt](https://github.com/anomalyco/blood). In WebAssembly it takes 237.6 KB compressed, which is more than any player should cost. So Bloodcast has a small one of its own, [core/vt_lite.blood](../core/vt_lite.blood), and splits the work into two modules:

- The player: terminal, search and seeking. The page loads only this.
- The editor: presets, secrets and pictures. Only the playground loads it.

The build fails if the player's script and module pass 90,000 bytes together, or 45,000 compressed.

## Checking it against the real thing

A small terminal is worth nothing if it shows the wrong thing. A test program feeds the same bytes to `vt_lite` and to `pkg/vt`, and compares every cell of the screen: the character, its colors and its style. Over four public recordings and two made to break it, all 87,821 cells match. The [benchmarks](../BENCHMARKS.md) list each one.

Patched files are checked in asciinema itself. All nine test recordings play there after patching, and event types that Bloodcast doesn't know come out unchanged.
