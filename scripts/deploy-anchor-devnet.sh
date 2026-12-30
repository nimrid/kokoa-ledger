#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../anchor"

if ! command -v solana >/dev/null 2>&1; then
  echo "solana CLI not found. Install Agave CLI: https://docs.anza.xyz/cli/install"
  exit 1
fi

if ! command -v anchor >/dev/null 2>&1; then
  echo "anchor CLI not found. Install AVM / Anchor 0.31.1: https://www.anchor-lang.com/docs/installation"
  exit 1
fi

solana config set --url https://api.devnet.solana.com
anchor build
anchor deploy --provider.cluster devnet
echo "Deployed cocoa_receipt_distributor to Solana devnet."
