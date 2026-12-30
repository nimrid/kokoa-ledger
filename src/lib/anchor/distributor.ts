import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { COCOA_DISTRIBUTOR_PROGRAM_ID } from "@/lib/constants";

// Precomputed Anchor 8-byte discriminators: sha256("global:<ix_name>")[0..8]
const ANCHOR_DISCRIMINATORS: Record<"initialize_epoch" | "claim_receipt", Buffer> = {
  initialize_epoch: Buffer.from([19, 114, 86, 107, 206, 21, 45, 39]),
  claim_receipt: Buffer.from([152, 17, 220, 46, 22, 147, 138, 116]),
};

function anchorDiscriminator(ixName: "initialize_epoch" | "claim_receipt"): Buffer {
  return ANCHOR_DISCRIMINATORS[ixName];
}

function u64Le(val: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(val, 0);
  return buf;
}

/**
 * Authority-scoped epoch distributor PDA:
 * seeds = ["epoch", tranche_mint, authority, epoch_index_le]
 */
export function deriveEpochDistributorPda(
  trancheMint: PublicKey,
  authority: PublicKey,
  epochIndex: bigint,
  programId: PublicKey = COCOA_DISTRIBUTOR_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("epoch"),
      trancheMint.toBuffer(),
      authority.toBuffer(),
      u64Le(epochIndex),
    ],
    programId
  );
}

/**
 * Atomic double-claim guard PDA:
 * seeds = ["claim", epoch_distributor, claimant]
 */
export function deriveClaimStatusPda(
  epochDistributor: PublicKey,
  claimant: PublicKey,
  programId: PublicKey = COCOA_DISTRIBUTOR_PROGRAM_ID
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("claim"), epochDistributor.toBuffer(), claimant.toBuffer()],
    programId
  );
}

export function deriveEpochVaultAta(
  epochDistributor: PublicKey,
  usdcMint: PublicKey
): PublicKey {
  return getAssociatedTokenAddressSync(
    usdcMint,
    epochDistributor,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
}

/**
 * Builds the `initialize_epoch` Anchor instruction for `cocoa_receipt_distributor`.
 */
export function buildInitializeEpochIx(params: {
  authority: PublicKey;
  trancheMint: PublicKey;
  usdcMint: PublicKey;
  epochIndex: bigint;
  merkleRoot: Uint8Array;
  totalAmount: bigint;
  snapshotSlot: bigint;
  shipmentRef: string;
  programId?: PublicKey;
}): { instruction: TransactionInstruction; epochDistributor: PublicKey; vaultAta: PublicKey } {
  const programId = params.programId ?? COCOA_DISTRIBUTOR_PROGRAM_ID;
  if (params.merkleRoot.length !== 32) {
    throw new Error("merkleRoot must be exactly 32 bytes.");
  }
  const refBytes = Buffer.from(params.shipmentRef, "utf8");
  if (refBytes.length === 0 || refBytes.length > 64) {
    throw new Error("shipmentRef must be 1 to 64 UTF-8 bytes.");
  }

  const [epochDistributor] = deriveEpochDistributorPda(
    params.trancheMint,
    params.authority,
    params.epochIndex,
    programId
  );
  const vaultAta = deriveEpochVaultAta(epochDistributor, params.usdcMint);

  const refLenBuf = Buffer.alloc(4);
  refLenBuf.writeUInt32LE(refBytes.length, 0);

  const data = Buffer.concat([
    anchorDiscriminator("initialize_epoch"),
    u64Le(params.epochIndex),
    Buffer.from(params.merkleRoot),
    u64Le(params.totalAmount),
    u64Le(params.snapshotSlot),
    refLenBuf,
    refBytes,
  ]);

  const instruction = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: true },
      { pubkey: params.trancheMint, isSigner: false, isWritable: false },
      { pubkey: params.usdcMint, isSigner: false, isWritable: false },
      { pubkey: epochDistributor, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  return { instruction, epochDistributor, vaultAta };
}

/**
 * Builds the `claim_receipt` Anchor transaction for a token holder with a Merkle proof.
 */
export function buildClaimReceiptTx(params: {
  claimant: PublicKey;
  epochDistributor: PublicKey;
  usdcMint: PublicKey;
  index: bigint;
  amount: bigint;
  proof: Uint8Array[];
  programId?: PublicKey;
}): Transaction {
  const programId = params.programId ?? COCOA_DISTRIBUTOR_PROGRAM_ID;
  const [claimStatus] = deriveClaimStatusPda(
    params.epochDistributor,
    params.claimant,
    programId
  );
  const vaultAta = deriveEpochVaultAta(params.epochDistributor, params.usdcMint);
  const claimantUsdcAta = getAssociatedTokenAddressSync(
    params.usdcMint,
    params.claimant,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const proofLenBuf = Buffer.alloc(4);
  proofLenBuf.writeUInt32LE(params.proof.length, 0);

  const data = Buffer.concat([
    anchorDiscriminator("claim_receipt"),
    u64Le(params.index),
    u64Le(params.amount),
    proofLenBuf,
    ...params.proof.map((p) => Buffer.from(p)),
  ]);

  const ix = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: params.claimant, isSigner: true, isWritable: true },
      { pubkey: params.epochDistributor, isSigner: false, isWritable: true },
      { pubkey: claimStatus, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: claimantUsdcAta, isSigner: false, isWritable: true },
      { pubkey: params.usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  return new Transaction().add(ix);
}

export async function fetchClaimStatusOnChain(
  connection: Connection,
  epochDistributor: PublicKey,
  claimant: PublicKey,
  programId: PublicKey = COCOA_DISTRIBUTOR_PROGRAM_ID
): Promise<{ claimed: boolean }> {
  const [claimStatus] = deriveClaimStatusPda(epochDistributor, claimant, programId);
  const info = await connection.getAccountInfo(claimStatus, "confirmed");
  return { claimed: info !== null };
}
