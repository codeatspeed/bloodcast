#!/bin/sh
# Downloads the four public recordings that the correctness tests use from asciinema.org into fixtures/public/.
# They belong to the people who made them, so they are not part of this repository.
set -eu
cd "$(dirname "$0")/.."
mkdir -p fixtures/public

get() { # <number on asciinema.org> <name> <SHA-256>
  file=fixtures/public/$2.cast
  if ! echo "$3  $file" | shasum -a 256 -c - >/dev/null 2>&1; then
    curl -fsSL --connect-timeout 10 --max-time 60 -o "$file" "https://asciinema.org/a/$1.cast?dl=1"
    echo "$3  $file" | shasum -a 256 -c -
  fi
}

get 335480 cli-335480 425cf634421b8eccc641420c52bb1ad264b5ab070741c1197627319be8dc8fe4
get 659042 dashing-659042 0f55dd24104e764147c205ead319514a1d67b3afd53e821a5c07e66958499b01
get 704212 durdraw-704212 87ae39e27c6aece6d2a69c528f0344c241b39b6a86c749d0a91bb4ebb285bc91
get 14 fedora-yum-14 22003e433375a88fd4591e68f9a8074799d087b1fed5b4c12bc262ebf3f6108a
