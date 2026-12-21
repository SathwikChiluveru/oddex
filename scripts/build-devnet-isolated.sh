#!/usr/bin/env bash
set -euo pipefail
umask 077
for executable in anchor solana-keygen cargo; do
  command -v "$executable" >/dev/null || { printf 'Missing required tool: %s\n' "$executable" >&2; exit 1; }
done
repository_root="$(cd "$(dirname "$0")/.." && pwd)"
build_root="$(mktemp -d "${TMPDIR:-/tmp}/oddex-devnet-build.XXXXXXXX")"
printf 'Private temporary build directory: %s\n' "$build_root"
cp "$repository_root/Cargo.toml" "$repository_root/Cargo.lock" "$repository_root/Anchor.toml" "$build_root/"
cp -R "$repository_root/programs" "$build_root/programs"
mkdir -p "$build_root/target/deploy"
for program in marco_exchange oddex_markets; do
  solana-keygen new --no-bip39-passphrase --silent --outfile "$build_root/target/deploy/${program}-keypair.json"
done
cd "$build_root"
anchor keys sync
anchor build
for program in marco_exchange oddex_markets; do
  program_id="$(solana-keygen pubkey "target/deploy/${program}-keypair.json")"
  test -s "target/deploy/${program}.so"
  test -s "target/idl/${program}.json"
  grep -Fq "$program_id" "programs/${program}/src/lib.rs" || { printf 'Program ID mismatch: %s\n' "$program" >&2; exit 1; }
  grep -Fq "$program_id" "target/idl/${program}.json" || { printf 'IDL address mismatch: %s\n' "$program" >&2; exit 1; }
  printf '%s %s\n' "$program" "$program_id"
done
printf 'Build artifacts and private program keypairs remain in %s\n' "$build_root"
printf 'This script performs no deployment. Keep keypairs private and never commit them.\n'
