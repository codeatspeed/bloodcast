<a href="https://codeatspeed.github.io/bloodcast/"><img src="https://raw.githubusercontent.com/codeatspeed/bloodcast/main/site/public/card.png" alt="bloodcast. Record the terminal. Cut the secrets." width="100%"></a>

bloodcast takes the keys and the waiting out of a terminal recording, and plays it on any web page. It reads and writes [asciinema](https://asciinema.org) files, so everything you make with it still plays there.

**[Website](https://codeatspeed.github.io/bloodcast/) · [Playground](https://codeatspeed.github.io/bloodcast/playground/) · [Guide](https://codeatspeed.github.io/bloodcast/guide/) · [How it works](https://codeatspeed.github.io/bloodcast/how-it-works/) · [Benchmarks](https://codeatspeed.github.io/bloodcast/benchmarks/)**

<img src="https://raw.githubusercontent.com/codeatspeed/bloodcast/main/assets/demo.gif" alt="A recording in the bloodcast player: a token is hidden as it is typed, a test fails and shows up red on the timeline, and the fix makes it pass" width="100%">

The token in that recording was really typed. A search of the file doesn't find it, because it was saved one letter at a time. bloodcast replays the recording and looks at the screen instead.

## Install

```sh
npm install -g bloodcast
```

It needs Node.js 20. Recording works on Linux, and on a Mac with Apple silicon and macOS 15. Everything else works everywhere. It is tested with real key presses, on Linux in Kitty, Ghostty, Alacritty, WezTerm, GNOME Terminal, Konsole, xterm, tmux and screen, and on a Mac in Terminal, iTerm2, Ghostty, Alacritty, WezTerm, VS Code, tmux and screen.

To record, start it, use your terminal as usual, and type `exit` to stop. On a Mac with an Intel chip, record with `asciinema rec demo.cast`: bloodcast opens that file too.

```sh
bloodcast rec demo.cast --scrub             # record your shell, and hide the secrets when you stop
bloodcast play demo.cast                    # play it in the terminal
bloodcast patch in.cast --preset ci -o out.cast  # shorten the waits, mark the errors, hide the secrets
bloodcast search out.cast "error"           # find the moment something was on the screen
bloodcast runbook out.cast -o runbook.md    # the commands and their times, as Markdown
bloodcast poster out.cast -o frame.svg      # one frame as a sharp picture
bloodcast bundle out.cast -o report.html    # player and recording in one file that works offline
```

## Put it on a page

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloodcast@0.1.0/web/blood-cast.min.js"></script>
<blood-cast src="demo.cast" chrome></blood-cast>
```

If you use asciinema-player today, change the import. The options, events and keyboard shortcuts are the same.

```js
import * as AsciinemaPlayer from 'bloodcast'

AsciinemaPlayer.create('/demo.cast', document.getElementById('demo'), { idleTimeLimit: 2 })
```

The player is 39.5 KB compressed, and asciinema-player is 89.7 KB. Search is built in: press `/`.

<img src="https://raw.githubusercontent.com/codeatspeed/bloodcast/main/assets/search.gif" alt="Searching a recording for a word, and jumping to the moment it was on the screen" width="100%">

## How it compares

| | bloodcast | asciinema |
| --- | --- | --- |
| Hides secrets | Yes, also when typed letter by letter | No |
| Shortens waits | Silence, spinners and long logs | Silence |
| Search in the player | Yes | No |
| Player, compressed | 39.5 KB | 89.7 KB |
| Formats | v1, v2 and v3 | v1, v2 and v3 |
| Records on | Linux and Mac with Apple silicon | Mac and Linux |
| Live streams and hosting | No | Yes |

[All benchmarks, and how to run them](BENCHMARKS.md)

## Before you share a recording

Look through it, and replace any real key that was on the screen. bloodcast knows about 250 kinds of keys, but a secret that looks like a commit hash can slip through, and up to seven letters of a key you only half typed can stay. [What it can miss](docs/how-it-works.md#finding-a-secret-nobody-wrote-down)

It is early software in a pre-alpha language, so expect rough edges.

## Work on it

It is written in [Blood](https://github.com/anomalyco/blood) 0.0.23.

```sh
blood pkg fetch                     # once
blood check --all-errors && blood test
npm/build.sh                        # everything: WebAssembly, the player, the command, the npm package
node --test npm/test.mjs
```

| Folder | |
| --- | --- |
| `core/` | The terminal, the file formats, secrets, presets, search and pictures |
| `commands/`, `cli/`, `cli_wasm/` | The command, as a native program and as WebAssembly |
| `term/` | `rec`, `play` and `cat` |
| `wasm/`, `web/` | The player |
| `wasm_studio/`, `studio/` | The editor in the playground |
| `oracle/` | Compares our terminal with Blood's own, and runs the benchmarks |
| `npm/`, `site/` | The package and the website |

## Thank you

To [asciinema](https://asciinema.org), for making terminal recording what it is and for its open file format, and to [Betterleaks](https://github.com/betterleaks/betterleaks), whose list of keys we use. bloodcast is a separate project.

[MIT](LICENSE)
