#!/bin/sh
# Builds the command for Linux on a Mac: scripts/build-linux.sh <out folder>
# musl is linked in, so each program runs on any distribution, old or new.
# musl and GCC's support library come from Debian's archive, at fixed versions.
# It needs an ld.lld: brew install lld
set -eu
cd "$(dirname "$0")/.."
out=$1
cache=$PWD/target/musl
mkdir -p "$out"

unpack() { # <folder> <SHA-1 in the archive> <SHA-256>
  if [ -f "$1/$2.done" ]; then return; fi
  mkdir -p "$1"
  curl -fsSL --retry 3 -o "$1/$2.deb" "https://snapshot.debian.org/file/$2"
  echo "$3  $1/$2.deb" | shasum -a 256 -c - >/dev/null
  tar -xOf "$1/$2.deb" data.tar.xz | tar -xJf - -C "$1"
  touch "$1/$2.done"
}

# The linker looks for GCC's files next to musl.
beside() { # <folder> <name of the processor>
  for f in crtbeginT.o crtend.o libgcc.a libgcc_eh.a; do
    install -m 644 "$1/usr/lib/gcc/$2-linux-gnu/14/$f" "$1/usr/lib/$2-linux-musl/$f"
  done
}

build() { # <name in npm> <name of the processor>
  beside "$cache/$1" "$2"
  BLOOD_CPU=generic BLOOD_MUSL_SYSROOT="$cache/$1" blood build cli --release --target "$2-unknown-linux-musl" -o "$out/bloodcast-linux-$1"
}

# musl-dev 1.2.5-3 and libgcc-14-dev 14.2.0-19
unpack "$cache/x64" 82a00aa8bda0e4085ed76c344bccf8061f4d8234 fb173bdd7a292097cb6c8b5418b11ea220d35d7a793e90df232a23f8b0d31f6c
unpack "$cache/x64" 9581fae9cbf1bb9b8e9c59405f71259c5bb8524f ca6f2d36d96b19b3eb71405b0b80134d8c89380b02204a2512e5c58ceb090628
unpack "$cache/arm64" cf27ab474624b5692b9abef9fcad1a2c7bc19300 0a169a57bb055830fe398aa2b04bed5541cc1736361e670192f0b3235a7b3662
unpack "$cache/arm64" 281cc6541ccd92caca0dfc9c5532620d3adf4af9 64b8ebc7182a69aa9525df6eab5e7eb849b947e350d821549f8a8a3e9b19e5ba
build x64 x86_64
build arm64 aarch64
