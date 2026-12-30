import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import {
  DynamicFeeSharingClient,
  deriveFeeVaultPdaAddress,
  deriveTokenVaultAddress,
  setTokenAccountOwnerTx,
} from "@meteora-ag/dynamic-fee-sharing-sdk";
import {
  DBC_EVENT_AUTHORITY,
  DBC_POOL_AUTHORITY,
  DBC_PROGRAM_ID,
} from "@/lib/constants";
import { fetchDbcPoolSummary } from "./dbc";

const DBC_WITHDRAW_MIGRATION_FEE_DISC = [237, 142, 45, 23, 129, 6, 222, 162];

/**
 * Builds the raw DBC `withdraw_migration_fee` CPI payload for partner claims (`flag = 0`).
 * Used directly because `@meteora-ag/dynamic-fee-sharing-sdk@1.1.0` inverts its JS-side
 * `hasPartner` validation check (`isPartner: true` -> `hasPartner = 0` -> checks `creator`).
 */
export function buildPartnerDbcMigrationFeePayload(): Buffer {
  return Buffer.from([...DBC_WITHDRAW_MIGRATION_FEE_DISC, 0]);
}

/**
 * Transfers ownership of a DAMM v2 Token-2022 position NFT account to the DFS PDA vault
 * so `fundByClaimDammV2Fee` passes Meteora DFS's position ownership check.
 */
export function buildTransferPositionNftToDfsTx(params: {
  positionNftAccount: PublicKey;
  currentOwner: PublicKey;
  dfsVaultPda: PublicKey;
}): Transaction {
  return setTokenAccountOwnerTx(
    params.positionNftAccount,
    params.currentOwner,
    params.dfsVaultPda,
    TOKEN_2022_PROGRAM_ID
  );
}

export interface DfsRecipientInput {
  address: string;
  shareBps: number;
}

export interface DfsVaultBreakdown {
  feeVault: string;
  tokenMint: string;
  tokenVault: string;
  totalFundedFee: bigint;
  totalShare: number;
  users: Array<{
    address: string;
    share: number;
    feeClaimed: bigint;
    feeUnclaimed: bigint;
  }>;
}

/**
 * Enforces Meteora DFS program & safety invariants before signing:
 * - 2 to 5 recipients
 * - Valid non-default Solana pubkeys
 * - Unique addresses (DFS program does not reject duplicates on-chain)
 * - Non-zero integer shares summing to 10,000 bps
 */
export function validateDfsRecipients(recipients: DfsRecipientInput[]): void {
  if (recipients.length < 2 || recipients.length > 5) {
    throw new Error("Dynamic Fee Sharing requires between 2 and 5 recipients.");
  }

  const seen = new Set<string>();
  let total = 0;

  for (const r of recipients) {
    let pk: PublicKey;
    try {
      pk = new PublicKey(r.address.trim());
    } catch {
      throw new Error(`Invalid recipient Solana address: ${r.address}`);
    }

    if (pk.equals(SystemProgram.programId)) {
      throw new Error("Recipient address cannot be the default system public key.");
    }

    const normalized = pk.toBase58();
    if (seen.has(normalized)) {
      throw new Error(`Duplicate recipient address detected: ${normalized}`);
    }
    seen.add(normalized);

    if (!Number.isInteger(r.shareBps) || r.shareBps <= 0) {
      throw new Error("Every recipient share must be an integer greater than zero.");
    }
    total += r.shareBps;
  }

  if (total !== 10_000) {
    throw new Error(
      `Recipient shares must sum to exactly 10,000 bps (100%). Current total: ${total} bps.`
    );
  }
}

export function deriveDfsVaultPda(base: PublicKey, tokenMint: PublicKey): PublicKey {
  return deriveFeeVaultPdaAddress(base, tokenMint);
}

export function deriveDfsTokenVault(feeVault: PublicKey): PublicKey {
  return deriveTokenVaultAddress(feeVault);
}

export async function buildCreateFeeVaultPdaTx(params: {
  connection: Connection;
  base: PublicKey;
  tokenMint: PublicKey;
  owner: PublicKey;
  payer: PublicKey;
  recipients: DfsRecipientInput[];
}): Promise<{ tx: Transaction; feeVaultPda: PublicKey }> {
  validateDfsRecipients(params.recipients);
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  const feeVaultPda = deriveFeeVaultPdaAddress(params.base, params.tokenMint);

  const tx = await client.createFeeVaultPda({
    base: params.base,
    tokenMint: params.tokenMint,
    tokenProgram: TOKEN_PROGRAM_ID,
    owner: params.owner,
    payer: params.payer,
    userShare: params.recipients.map((r) => ({
      address: new PublicKey(r.address.trim()),
      share: r.shareBps,
    })),
  });

  return { tx, feeVaultPda };
}

export async function buildFundFeeVaultTx(params: {
  connection: Connection;
  feeVault: PublicKey;
  funder: PublicKey;
  amountAtomic: bigint;
}): Promise<Transaction> {
  if (params.amountAtomic <= 0n) {
    throw new Error("Funding amount must be greater than zero.");
  }
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.fundFeeVault({
    feeVault: params.feeVault,
    funder: params.funder,
    fundAmount: new BN(params.amountAtomic.toString()),
  });
}

/**
 * Guarded user fee claim: refuses to build a claim transaction when feeUnclaimed === 0n
 * because Meteora DFS advances the recipient checkpoint even on rounded-zero claims.
 */
export async function buildClaimUserFeeTx(params: {
  connection: Connection;
  feeVault: PublicKey;
  user: PublicKey;
  payer: PublicKey;
  feeUnclaimed: bigint;
}): Promise<Transaction> {
  if (params.feeUnclaimed <= 0n) {
    throw new Error(
      "No claimable balance (0 USDC). Claiming at zero would advance your checkpoint without payout."
    );
  }
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.claimUserFee({
    feeVault: params.feeVault,
    user: params.user,
    payer: params.payer,
  });
}

/**
 * Routes a recipient's DFS claim directly into another receiver's ATA
 * (e.g., routing the Holder Payout Pool share into the Anchor Epoch Distributor PDA vault).
 */
export async function buildClaimUserFee2ToReceiverTx(params: {
  connection: Connection;
  feeVault: PublicKey;
  user: PublicKey;
  payer: PublicKey;
  receiver: PublicKey;
  feeUnclaimed: bigint;
}): Promise<Transaction> {
  if (params.feeUnclaimed <= 0n) {
    throw new Error(
      "No claimable balance (0 USDC) in the Holder Payout Pool slot."
    );
  }
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.claimUserFee2({
    feeVault: params.feeVault,
    user: params.user,
    payer: params.payer,
    receiver: params.receiver,
  });
}

export async function buildFundFromDbcPartnerTradingFeeTx(params: {
  connection: Connection;
  signer: PublicKey;
  feeVault: PublicKey;
  poolConfig: PublicKey;
  virtualPool: PublicKey;
}): Promise<Transaction> {
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.fundByClaimDbcPartnerTradingFee({
    signer: params.signer,
    feeClaimer: params.feeVault,
    feeVault: params.feeVault,
    poolConfig: params.poolConfig,
    virtualPool: params.virtualPool,
  });
}

export async function buildFundFromDbcMigrationFeeTx(params: {
  connection: Connection;
  signer: PublicKey;
  feeVault: PublicKey;
  poolConfig: PublicKey;
  virtualPool: PublicKey;
}): Promise<Transaction> {
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  const pool = await fetchDbcPoolSummary(params.virtualPool.toBase58());
  if (!pool) {
    throw new Error("DBC virtual pool not found on devnet.");
  }

  const tokenVault = deriveTokenVaultAddress(params.feeVault);
  const quoteMint = new PublicKey(pool.quoteMint);
  const quoteVault = new PublicKey(pool.quoteVault);
  const payload = buildPartnerDbcMigrationFeePayload();

  const remainingAccounts = [
    { pubkey: DBC_POOL_AUTHORITY, isSigner: false, isWritable: false },
    { pubkey: params.poolConfig, isSigner: false, isWritable: true },
    { pubkey: params.virtualPool, isSigner: false, isWritable: true },
    { pubkey: tokenVault, isSigner: false, isWritable: true },
    { pubkey: quoteVault, isSigner: false, isWritable: true },
    { pubkey: quoteMint, isSigner: false, isWritable: false },
    { pubkey: params.feeVault, isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: DBC_EVENT_AUTHORITY, isSigner: false, isWritable: false },
    { pubkey: DBC_PROGRAM_ID, isSigner: false, isWritable: false },
  ];

  return client.program.methods
    .fundByClaimingFee(payload)
    .accountsPartial({
      feeVault: params.feeVault,
      tokenVault,
      signer: params.signer,
      sourceProgram: DBC_PROGRAM_ID,
    })
    .remainingAccounts(remainingAccounts)
    .transaction();
}

export async function buildFundFromDbcPartnerSurplusTx(params: {
  connection: Connection;
  signer: PublicKey;
  feeVault: PublicKey;
  poolConfig: PublicKey;
  virtualPool: PublicKey;
}): Promise<Transaction> {
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.fundByWithdrawDbcPartnerSurplus({
    signer: params.signer,
    feeVault: params.feeVault,
    poolConfig: params.poolConfig,
    virtualPool: params.virtualPool,
  });
}

export async function buildFundFromDammV2FeeTx(params: {
  connection: Connection;
  signer: PublicKey;
  owner: PublicKey;
  feeVault: PublicKey;
  dammV2Pool: PublicKey;
  dammV2Position: PublicKey;
  dammV2PositionNftAccount: PublicKey;
}): Promise<Transaction> {
  const client = new DynamicFeeSharingClient(params.connection, "confirmed");
  return client.fundByClaimDammV2Fee({
    signer: params.signer,
    owner: params.owner,
    feeVault: params.feeVault,
    dammV2Pool: params.dammV2Pool,
    dammV2Position: params.dammV2Position,
    dammV2PositionNftAccount: params.dammV2PositionNftAccount,
  });
}

export async function fetchDfsVaultState(
  connection: Connection,
  feeVault: PublicKey
): Promise<DfsVaultBreakdown | null> {
  const client = new DynamicFeeSharingClient(connection, "confirmed");
  try {
    const vault = await client.getFeeVault(feeVault);
    if (!vault) return null;
    const breakdown = await client.getFeeBreakdown(feeVault);
    const shareMap = new Map<string, number>();
    for (const entry of vault.users ?? []) {
      shareMap.set(entry.address.toBase58(), Number(entry.share));
    }
    return {
      feeVault: feeVault.toBase58(),
      tokenMint: vault.tokenMint.toBase58(),
      tokenVault: deriveTokenVaultAddress(feeVault).toBase58(),
      totalFundedFee: BigInt(vault.totalFundedFee.toString()),
      totalShare: Number(vault.totalShare),
      users: (breakdown?.userFees ?? []).map((u) => {
        const addr = u.address.toBase58();
        return {
          address: addr,
          share: shareMap.get(addr) ?? 0,
          feeClaimed: BigInt(u.feeClaimed.toString()),
          feeUnclaimed: BigInt(u.feeUnclaimed.toString()),
        };
      }),
    };
  } catch {
    return null;
  }
}
