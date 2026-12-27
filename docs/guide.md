# Guide

## Install

```sh
npm install -g bloodcast    # the command. Needs Node.js 20 or newer
npm install bloodcast       # the player, in your web project
```

On Linux, and on a Mac with Apple silicon and macOS 15 or newer, the command is a native program. Everywhere else the same code runs as WebAssembly, and can do everything except `rec`, `play` and `cat`.

## Put a recording on a page

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloodcast@0.1.0/web/blood-cast.min.js"></script>
<blood-cast src="demo.cast" chrome></blood-cast>
```

To host the files yourself, copy `blood-cast.min.js` and `bloodcast.wasm` from the package's `web` folder and keep them next to each other. The player has no dependencies.

The text is real text, so visitors can select and copy it. The bars of the timeline show how much was printed at each moment, and errors are red.

## Options of the player

These are attributes of `<blood-cast>`.

| Attribute | Values | What it does |
| --- | --- | --- |
| `src` | address | The recording: asciicast v1, v2 or v3. |
| `theme` | `pulse`, `asciinema`, `catppuccin`, `dracula`, `gruvbox`, `monokai`, `nord`, `seti`, `solarized-dark`, `solarized-light`, `tango`, `tokyo-night` | The colors. `auto/nord` uses the colors saved in the recording, and `nord` when there are none. Without this attribute: `auto/pulse`. |
| `chrome` | | Shows the title and a search button on top. |
| `keys` | | Shows the recorded keystrokes. |
| `autoplay` | | Starts by itself. |
| `preload` | `none` | Loads the recording only when someone presses play. |
| `loop` | nothing, or a number | Repeats forever, or this many times. |
| `speed` | number | How fast to play. `1` without it. |
| `start-at` | `83`, `1:23`, `1:02:03` | Where to start. |
| `idle-time-limit` | seconds | Shortens longer pauses. Without it, the limit saved in the recording. `0` keeps every pause. |
| `poster` | `npt:1:23` or `data:text/plain,Hello` | What to show before it plays. |
| `markers` | `[[5, "Install"], 25]` | Replaces the markers in the recording. |
| `pause-on-markers` | | Pauses at every marker. |
| `audio-url` | address | Sound to play along. |
| `controls` | `auto`, `false` | `auto` shows the controls while the mouse moves, `false` never does. |
| `fit` | `width`, `height`, `both`, `none` | How the text fills the element. `height` and `both` need an element with a fixed height. Without it, the text fills the width, up to 17 px. |
| `cols`, `rows` | number | The room to keep before the recording has loaded. |
| `cursor-mode` | `steady`, `blinking`, `hidden` | |
| `terminal-font-size` | `small`, `medium`, `big`, `20px` | Only with `fit="none"`. |
| `terminal-font-family` | list of fonts | Without it, Geist Mono if the page has it, or the font of the system. |
| `terminal-line-height` | number | |
| `no-hash` | | Leaves `#t=14.2&q=error` in the address of the page alone. |
| `wasm-url` | address | Where `bloodcast.wasm` is, if it is not next to the script. |

## Coming from asciinema-player

Change the import. The options, events, methods and keyboard shortcuts have the same names.

```js
import * as AsciinemaPlayer from 'bloodcast'

AsciinemaPlayer.create('/demo.cast', document.getElementById('demo'), { idleTimeLimit: 2, poster: 'npt:0:12' })
```

Two things are missing: live streams, and `cols` and `rows` that override the size of a recording.

## Use it from JavaScript

`create(src, element, options)` takes the options above in camel case, such as `idleTimeLimit`. `src` is an address, `{ url, fetchOpts }`, or `{ data }` with the recording itself or a function that returns it.

- Methods: `play()`, `pause()`, `seek(to)`, `getCurrentTime()`, `getDuration()` and `dispose()`. `seek` takes seconds, `'50%'`, `{ marker: 2 }`, `{ marker: 'prev' }` or `{ marker: 'next' }`.
- Events: `play`, `playing`, `pause`, `ended`, `input`, `marker` and `error`.
- The element is `player.el`. It adds `search(query, limit)`, `stepFrame(delta)`, `seekEvent(index)` and `exportSvg()`.

## Keyboard shortcuts

| Key | What it does |
| --- | --- |
| `Space` | Play or pause |
| `/` | Search |
| `Enter` | Go to the chosen result |
| `←` `→` | 5 seconds back or forward. With `Shift`, a tenth of the recording |
| `[` `]` | Previous or next step: a command, a chapter or an error |
| `0` to `9` | Go to 0% to 90% |
| `,` `.` | One event back or forward |
| `K` | Show the keystrokes |
| `S` | Save this frame as an SVG |
| `F` | Full screen |
| `M` | Mute |
| `?` | List the shortcuts |

The address of the page follows along, so `#t=14.2&q=error` links to a moment and what to look for.

## Record and play in the terminal

`rec`, `play` and `cat` work on Linux (x64 and arm64) and on a Mac with Apple silicon. Elsewhere, record with `asciinema rec`. Bloodcast reads its files.

It should work in any terminal. It is tested with real key presses:

- **Linux, on every change:** Kitty, Ghostty, Alacritty, WezTerm, GNOME Terminal, Konsole, xterm, tmux and screen.
- **Mac, from time to time:** Terminal, iTerm2, Ghostty, Alacritty, WezTerm, VS Code, tmux and screen. Kitty is tested by hand, because GitHub's Macs cannot run it.

The test types two made-up keys while it records with `--scrub -I`, and fails if six letters of either are left in the file.

```sh
bloodcast rec demo.cast                          # your shell, until you type exit
bloodcast rec demo.cast -c "npm test" --return   # one command, and its exit status
bloodcast rec demo.cast --scrub --redact acme    # hide secrets when the recording ends
bloodcast play demo.cast --speed 2               # space pauses, ] goes to the next marker, q quits
```

The options of `rec` have the names that `asciinema rec` uses: `-c`, `-t`, `-i`, `-I`, `-a`, `-q`, `--overwrite`, `--headless`, `--window-size`, `--capture-env`, `--return`, and `-f v2` or `-f v3` (the default). `ctrl+\` pauses and resumes. Paused time is left out.

- Every event is written at once, so the recording survives a crash or a closed window.
- With `-I`, keys are recorded too, but not what you type at a password prompt that hides it.
- `--scrub` works on the finished file. Until the recording ends, the file on your disk still has the secrets in it.

`play` takes `-s` (speed), `-i` (longest pause), `-l` (loop) and `-m` (pause on markers). `cat` prints all the output at once.

## Hide secrets and cut the waiting

```sh
bloodcast patch in.cast --preset ci --scrub --redact "project-x" -o out.cast
```

A preset says what kind of recording it is: which waits to shorten, what to mark, and whether to hide secrets without being asked.

| Preset | For | Hides secrets | Shortens waits over | Plays them at |
| --- | --- | --- | ---: | ---: |
| `ci` | Builds and tests. Marks errors, failures and panics | Yes | 0.8 s | 16× |
| `agent` | Coding agents such as Claude Code. Marks what they do, and errors | Yes | 0.6 s | 20× |
| `tutorial` | Lessons. Makes a chapter of every command | With `--scrub` | 1.5 s | 12× |
| `incident` | Fixing an outage. Also hides emails, IP addresses, cookies and long codes such as commit hashes | Yes | 2 s | 8× |
| `sec` | Security testing. Marks its phases, and also hides emails, IP addresses and cookies | Yes | 1.5 s | 10× |
| `demo` | As short as possible, for a README | Yes | 0.7 s | 15× |
| `none` | Only what you ask for | With `--scrub` | | |

`--redact` hides a text of your own, and you can repeat it. The patched file keeps its format, and still plays in asciinema.

## Search, commands, pictures

```sh
bloodcast search out.cast "error"                # every moment it was on the screen
bloodcast runbook out.cast -o runbook.md         # the commands and their times, as Markdown
bloodcast poster out.cast --at 12.4 -o frame.svg # one frame. Without --at, a full one
bloodcast convert in.cast --to v3 -o out.cast    # v1, v2 or v3 into v2 or v3
```

`poster` takes `--chrome` to add the title, and `--theme` with `pulse`, `tokyo-night`, `catppuccin`, `gruvbox` or `dracula`.

## One file that works offline

`bloodcast bundle` puts the player and the recording into one HTML file. It loads nothing from the network, so you can attach it to a build or an email.

```sh
bloodcast bundle out.cast -o report.html
```

## Link to a recording

The [playground](https://codeatspeed.github.io/bloodcast/playground/) opens any recording that a browser may load, such as one in a GitHub repository. Put a picture of it in your README and link there:

```markdown
[![The failing build](frame.svg)](https://codeatspeed.github.io/bloodcast/playground/?url=https://raw.githubusercontent.com/you/repo/main/ci.cast)
```

The recording goes straight from its server to the visitor's browser. Add `&preset=ci` to patch it on the way, or `&theme=nord` for other colors.

## What patching adds to the file

Commands, chapters and markers go into a `bloodcast` field in the first line of the file. Other players ignore it.

```json
{
  "version": 2, "width": 120, "height": 36,
  "bloodcast": {
    "version": 1,
    "preset": "ci",
    "chapters": [[0.0, "Setup"], [9.4, "Tests"]],
    "markers": [{ "t": 12.1, "kind": "error", "label": "PANIC: index out of bounds", "color": "#ef4444" }],
    "commands": [{ "t": 1.2, "cmd": "cargo test --release" }],
    "rules": { "collapse_stasis_ms": 800, "stasis_speed": 16.0 }
  }
}
```

## Limits

- **Check before you share.** Bloodcast can miss a kind of secret that it doesn't know. [What it can miss](how-it-works.md#finding-a-secret-nobody-wrote-down)
- **Recording needs Linux or a newer Mac**, one with Apple silicon and macOS 15.
- **There are no live streams**, and there is no hosting. Upload the file wherever you keep your pages.
- **Some rare things look different** from a real terminal: joined emoji such as families, custom tab stops, and text that wraps again when the window is resized.
- **Sound is barely tested.**
- **It is early.** Blood is a pre-alpha language, so expect rough edges.
