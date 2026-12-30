import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, AccountLayout } from "@solana/spl-token";
import { DAMM_V2_POOL_AUTHORITY, DBC_POOL_AUTHORITY } from "@/lib/constants";
import type { HolderEntitlement } from "./merkle";

export interface RawHolderBalance {
  wallet: string;
  balance: bigint;
}

/**
 * Protocol pool vaults are owned by Meteora's global pool_authority PDAs rather than
 * individual pool addresses. Excluding these owners guarantees LP/curve reserves can
 * never leak into circulating holder snapshots.
 */
export function getDefaultExcludedSnapshotOwners(): string[] {
  return [DBC_POOL_AUTHORITY.toBase58(), DAMM_V2_POOL_AUTHORITY.toBase58()];
}

/**
 * Computes deterministic pro-rata USDC entitlements for circulating tranche holders,
 * strictly excluding protocol pool vaults (DBC base vault, DAMM v2 vault, etc.).
 * Integer division remainder is assigned to the largest circulating holder so
 * sum(entitlements) === totalUsdcAtomic.
 */
export function computeHolderAllocations(
  balances: RawHolderBalance[],
  totalUsdcAtomic: bigint,
  excludedWallets: Set<string>
): HolderEntitlement[] {
  if (totalUsdcAtomic <= 0n) {
    throw new Error("Total USDC allocation must be greater than zero");
  }

  // Merge duplicate wallet entries (e.g., multiple token accounts owned by same wallet)
  const merged = new Map<string, bigint>();
  for (const item of balances) {
    if (excludedWallets.has(item.wallet)) continue;
    if (item.balance <= 0n) continue;
    merged.set(item.wallet, (merged.get(item.wallet) ?? 0n) + item.balance);
  }

  const eligible = Array.from(merged.entries())
    .map(([wallet, balance]) => ({ wallet, balance }))
    .sort((a, b) => {
      if (b.balance !== a.balance) return b.balance > a.balance ? 1 : -1;
      return a.wallet.localeCompare(b.wallet);
    });

  if (eligible.length === 0) {
    throw new Error("No circulating holders found after excluding protocol vaults");
  }

  const totalCirculating = eligible.reduce((sum, h) => sum + h.balance, 0n);
  let distributed = 0n;

  const rawAmounts = eligible.map((holder) => {
    const share = (holder.balance * totalUsdcAtomic) / totalCirculating;
    distributed += share;
    return {
      wallet: holder.wallet,
      tokenBalance: holder.balance,
      amount: share,
    };
  });

  const dust = totalUsdcAtomic - distributed;
  if (dust > 0n && rawAmounts.length > 0) {
    rawAmounts[0].amount += dust;
  }

  return rawAmounts
    .filter((r) => r.amount > 0n)
    .map((r, index) => ({
      index,
      wallet: r.wallet,
      tokenBalance: r.tokenBalance.toString(),
      amount: r.amount.toString(),
    }));
}

/**
 * Snapshots live SPL token holders on Solana devnet for `trancheMint`,
 * returning owner wallet addresses and balances alongside the snapshot slot.
 */
export async function fetchCirculatingHolders(
  connection: Connection,
  trancheMint: string,
  excludedAddresses: string[]
): Promise<{ holders: RawHolderBalance[]; snapshotSlot: number }> {
  const mintPubkey = new PublicKey(trancheMint);
  const excludedSet = new Set([
    ...getDefaultExcludedSnapshotOwners(),
    ...excludedAddresses.filter(Boolean),
  ]);
  const snapshotSlot = await connection.getSlot("confirmed");

  const accounts = await connection.getProgramAccounts(TOKEN_PROGRAM_ID, {
    commitment: "confirmed",
    filters: [
      { dataSize: AccountLayout.span },
      { memcmp: { offset: 0, bytes: mintPubkey.toBase58() } },
    ],
  });

  const holders: RawHolderBalance[] = [];
  for (const { pubkey, account } of accounts) {
    const tokenAccountAddr = pubkey.toBase58();
    if (excludedSet.has(tokenAccountAddr)) continue;

    const decoded = AccountLayout.decode(account.data);
    const owner = new PublicKey(decoded.owner).toBase58();
    if (excludedSet.has(owner)) continue;

    const amount = decoded.amount;
    if (amount > 0n) {
      holders.push({ wallet: owner, balance: amount });
    }
  }

  return { holders, snapshotSlot };
}
