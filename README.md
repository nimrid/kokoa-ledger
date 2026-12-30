# Kokoa Ledger

Fractionalized specialty cocoa pre-harvest offtake contracts on **Solana Devnet**, settled in USDC.

Kokoa Ledger pairs **Meteora Dynamic Bonding Curve (DBC)**, **Meteora DAMM v2**, **Meteora Dynamic Fee Sharing (DFS)**, and a custom **Anchor Merkle Receipt Distributor** (`cocoa_receipt_distributor`) so vetted cocoa cooperatives can raise upfront USDC working capital while export receipts flow automatically back on-chain for token holders to claim directly.

---

## Live Solana Devnet Programs & Mints

| Component | Devnet Address |
|---|---|
| **Meteora Dynamic Bonding Curve (DBC)** | `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN` |
| **Meteora DAMM v2** | `cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG` |
| **Meteora Dynamic Fee Sharing (DFS)** | `dfsdo2UqvwfN8DuUVrMRNfQe11VaiNoKcMqLHVvDPzh` |
| **Kokoa Merkle Receipt Distributor (`cocoa_receipt_distributor`)** | `6TzRMAP9mbSCuewqJDyryNuTqfDhXQdYNLnMcpaaz2AP` |
| **Devnet Test USDC (`tUSDC`, 6 decimals)** | `GjBZt1WaPGnDqdSbZMWmUeQA4tUSr5J5hn5EHJSWiNK6` |
| **Circle Devnet USDC** | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |

---

## How It Works

1. **Origination (`/issuer`)**: A cocoa cooperative creates an immutable **Meteora DFS PDA vault** (2–5 fixed stakeholder wallets summing to `10,000` bps) and launches a **Meteora DBC** harvest tranche (`CollectFeeMode.QuoteToken`, `feeClaimer = dfsVaultPda`, configurable working-capital migration fee).
2. **Upfront Raise & Secondary Market (`/desk`)**: Backers buy and sell tranche tokens in USDC on the DBC curve. Once the graduation threshold is met, the pool migrates to **Meteora DAMM v2**, releasing the working-capital migration fee into the DFS vault while seeding secondary liquidity.
3. **Export Receipts & Trustless Claims (`/claims`)**: Export USDC receipts (`fundFeeVault`) plus DBC/DAMM v2 trading & LP fees flow into the DFS PDA vault. Stakeholders claim their fixed splits directly, while the designated **Holder Payout Pool** routes its share via `claimUserFee2` into an authority-scoped Anchor epoch PDA vault (`cocoa_receipt_distributor`), where any circulating token holder claims pro-rata USDC with a Keccak-256 Merkle proof.

---

## Local Development

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

### Tests & Verification

```bash
pnpm test -- --run
pnpm typecheck
cargo test --manifest-path anchor/programs/cocoa_receipt_distributor/Cargo.toml
```

### Deploying on Vercel + Upstash Redis

1. Import `nimrid/kokoa-ledger` in Vercel (Next.js 15 is auto-detected).
2. Attach an **Upstash Redis** database from the Vercel Marketplace (or copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from Upstash Console — the storage adapter supports both `UPSTASH_REDIS_REST_*` and `KV_REST_API_*` env vars automatically).
3. Add these environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com`
   - `NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID=6TzRMAP9mbSCuewqJDyryNuTqfDhXQdYNLnMcpaaz2AP`
   - `NEXT_PUBLIC_TEST_USDC_MINT=GjBZt1WaPGnDqdSbZMWmUeQA4tUSr5J5hn5EHJSWiNK6`
   - `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` *(or `KV_REST_API_URL` & `KV_REST_API_TOKEN`)*
   - *(Optional)* `FAUCET_KEYPAIR_JSON` if you want the 1-click `tUSDC` faucet enabled on Vercel.

### Deploying the Anchor Program (SBPF v3 / SIMD-0500)

```bash
./scripts/deploy-anchor-devnet.sh
```
