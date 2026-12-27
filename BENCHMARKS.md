# Benchmarks

## How it was measured

Everything here ran on an Apple M2 with Blood 0.0.23, Node.js 24.24.0 and asciinema 2.4.0. The numbers are what the scripts at the end of this page print, and [bench/results.json](bench/results.json) holds them all.

The speed tests use one large recording: 13.1 MB with 102,000 events. It is generated, and simulates a build of 45 minutes with long spinners, colored errors and one AWS key. The correctness tests use four public recordings from asciinema.org ([14](https://asciinema.org/a/14), [335480](https://asciinema.org/a/335480), [659042](https://asciinema.org/a/659042) and [704212](https://asciinema.org/a/704212)), which `scripts/public-casts.sh` downloads, and two that were made to break things.

## What the player costs to download

| | Uncompressed | Compressed |
| --- | ---: | ---: |
| **bloodcast 0.1.0** | **89,002 B** | **39,452 B** |
| asciinema-player 3.19.0 | 248,111 B | 89,691 B |
| xterm.js 6.0.0, for scale | 495,775 B | 123,376 B |

This counts scripts, styles and WebAssembly. xterm.js is a complete terminal that you can type into, so it does more than either player. The others were installed from npm and compressed the same way, with `gzip -9`. The playground also loads an editor of 250 KB compressed. A page with only the player on it never does.

## Opening, searching and jumping

| On the 13.1 MB recording | Fastest | Median | Slow end |
| --- | ---: | ---: | ---: |
| Open it and index every line, native | 69.35 ms | **70.15 ms** | 73.56 ms |
| The same in WebAssembly | 120.07 ms | **120.08 ms** | 174.57 ms |
| Search 23,135 lines, native | 0.016 ms | **0.050 ms** | 3.066 ms |
| The same in WebAssembly | 0.034 ms | **0.078 ms** | 4.194 ms |
| Jump to a random moment, native | 0.003 ms | **0.038 ms** | 0.065 ms |
| The same in WebAssembly | 0.029 ms | **0.091 ms** | 0.141 ms |

The slow end is the slowest of 5 native and 3 WebAssembly runs for opening, and the 95th percentile of 25 searches and 50 jumps. A search is slow when few lines match exactly, because it then has to read most of them.

## Reading terminal output

| | Speed |
| --- | ---: |
| `pkg/vt`, the complete terminal that comes with Blood | 1,519 MB/s |
| `core/vt_lite`, the small one in bloodcast | 437 MB/s |
| Opening a recording in WebAssembly, with parsing and indexing | 104 MB/s |

Our terminal is slower than Blood's own. We use it because it is far smaller: `pkg/vt` alone would add 237.6 KB to the download.

## Is the screen right?

Both terminals get the same bytes, and a program compares every cell: the character, its colors and its style.

| Recording | Events | Cells compared | The same |
| --- | ---: | ---: | ---: |
| `durdraw-704212` | 382 | 22,876 | 100% |
| `dashing-659042` | 962 | 11,005 | 100% |
| `fedora-yum-14` | 4,786 | 20,520 | 100% |
| `cli-335480` | 784 | 8,100 | 100% |
| `torture-events` | 11 | 10,920 | 100% |
| `torture-split-secrets` | 133 | 14,400 | 100% |
| **All** | **7,058** | **87,821** | **100%** |

This is one reference, so a mistake that both make would not show. The two do differ in places that these recordings don't reach: joined emoji such as families, custom tab stops, wrapping again after a resize, the alignment test pattern, and where the cursor goes when a line is deleted.

## Patching

With the `ci` preset, the 45 minutes become 4 minutes and 3 seconds (2,700 s to 242.93 s). That took 626 ms, marked 61 errors and hid the key.

Every recording below was patched and then played with asciinema:

| Recording | Preset | Before | After | Hidden | Plays |
| --- | --- | ---: | ---: | ---: | --- |
| `durdraw-704212` | `demo` | 24.02 s | 16.38 s | 0 | Yes |
| `dashing-659042` | `demo` | 4.58 s | 4.58 s | 0 | Yes |
| `fedora-yum-14` | `tutorial` | 604 s | 456.47 s | 0 | Yes |
| `cli-335480` | `tutorial` | 119.21 s | 77.8 s | 0 | Yes |
| `tutorial` | `tutorial` | 22.61 s | 18 s | 0 | Yes |
| `ci-failure` | `ci` | 23.38 s | 20.19 s | 3 | Yes |
| `agent-run` | `agent` | 28.34 s | 21.49 s | 2 | Yes |
| `torture-events` | `tutorial` | 1 s | 1 s | 0 | Yes |
| `torture-split-secrets` | `incident` | 1.19 s | 1.19 s | 9 | Yes |

`torture-events` has event types that nobody knows, and they came out unchanged. `torture-split-secrets` hides an AWS key, a JWT, GitHub tokens and more between color codes. None of them was left.

## Compared with others

| | bloodcast | asciinema-player 3.19.0 | VHS |
| --- | --- | --- | --- |
| On the page | 39.5 KB | 89.7 KB | A GIF or a video |
| Select and copy the text | Yes | Yes | No |
| Search the output | Yes | No | No |
| Timeline | Activity, commands and errors | Markers | None |
| Hides secrets | Yes | No | No |
| Shortens waits | Silence, spinners and long logs | Silence | In its script |
| Save a frame as SVG | Yes | No | No |
| Live streams | No | Yes | No |
| Records a terminal | On Linux and a Mac with Apple silicon | With the asciinema command | Runs a script |

## Measure it again

You need Blood 0.0.23, Node.js, Python and asciinema.

```sh
blood build cli --release -o dist/bloodcast
blood build oracle --release -o dist/bloodcast-oracle

./dist/bloodcast-oracle gen-torture fixtures      # also makes the 13 MB recording
scripts/public-casts.sh
./dist/bloodcast-oracle diff fixtures/public/*.cast fixtures/torture-events.cast fixtures/torture-split-secrets.cast
./dist/bloodcast-oracle bench fixtures/stress-10mb.cast

node scripts/bench-wasm.mjs
python3 scripts/verify-compat.py
```
