#!/bin/bash
# Deploy completo a devnet + datos de demo. Correr en WSL/Linux desde /program.
#   bash scripts/deploy-devnet.sh [TENDERO_PUBKEY]
set -euo pipefail
solana config set -u devnet >/dev/null
echo "Deployer: $(solana address)  saldo: $(solana balance)"
anchor build
anchor deploy --provider.cluster devnet
node ../shared/scripts/sync-idl.mjs
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=${ANCHOR_WALLET:-$HOME/.config/solana/id.json} \
  TENDERO_PUBKEY=${1:-} npx ts-node scripts/demo-setup.ts
