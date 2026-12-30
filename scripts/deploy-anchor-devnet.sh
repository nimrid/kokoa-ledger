#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.avm/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANCHOR_DIR="$ROOT_DIR/anchor"

cd "$ANCHOR_DIR"

solana config set --url https://api.devnet.solana.com >/dev/null
cargo build-sbf --tools-version v1.57 --arch v3 \
  --manifest-path programs/cocoa_receipt_distributor/Cargo.toml \
  --sbf-out-dir target/deploy

PROGRAM_KEYPAIR="$ANCHOR_DIR/target/deploy/cocoa_receipt_distributor-keypair.json"
PROGRAM_ID="$(solana-keygen pubkey "$PROGRAM_KEYPAIR")"

echo "Deploying cocoa_receipt_distributor ($PROGRAM_ID) to Solana devnet..."
solana program deploy \
  --program-id "$PROGRAM_KEYPAIR" \
  "$ANCHOR_DIR/target/deploy/cocoa_receipt_distributor.so"

ENV_FILE="$ROOT_DIR/.env.local"
if [ -f "$ENV_FILE" ] && grep -q "^NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID=" "$ENV_FILE"; then
  sed -i "s|^NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID=.*|NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID=$PROGRAM_ID|" "$ENV_FILE"
else
  echo "NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID=$PROGRAM_ID" >> "$ENV_FILE"
fi

echo "Deployed! Program ID: $PROGRAM_ID"
echo "Explorer: https://explorer.solana.com/address/$PROGRAM_ID?cluster=devnet"
