import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { DEVNET_RPC_URL } from "@/lib/constants";
import { buildMerkleTree } from "@/lib/merkle";
import {
  computeHolderAllocations,
  fetchCirculatingHolders,
} from "@/lib/snapshot";
import {
  getTranche,
  listEpochs,
  saveEpoch,
  type EpochRecord,
} from "@/lib/storage";
import {
  deriveEpochDistributorPda,
  deriveEpochVaultAta,
} from "@/lib/anchor/distributor";

export async function GET(
  _request: Request,
  context: { params: Promise<{ trancheMint: string }> }
) {
  try {
    const { trancheMint } = await context.params;
    const epochs = listEpochs(trancheMint);
    return NextResponse.json({ epochs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list epochs" },
      { status: 500 }
    );
  }
}

/**
 * Snapshots live circulating SPL token holders on devnet for `trancheMint`,
 * excluding protocol pool vaults (DBC base vault & migrated DAMM v2 vault),
 * builds the deterministic Keccak-256 Merkle tree, and persists the epoch manifest.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ trancheMint: string }> }
) {
  try {
    const { trancheMint } = await context.params;
    const body = (await request.json()) as {
      authority: string;
      totalAmountAtomic: string;
      shipmentRef: string;
      usdcMint: string;
      initTxSignature?: string;
      fundTxSignature?: string;
    };

    const trancheMintPk = new PublicKey(trancheMint);
    const authorityPk = new PublicKey(body.authority);
    const usdcMintPk = new PublicKey(body.usdcMint);
    const totalAmount = BigInt(body.totalAmountAtomic);

    if (!body.shipmentRef?.trim() || body.shipmentRef.length > 64) {
      return NextResponse.json(
        { error: "shipmentRef must be between 1 and 64 characters." },
        { status: 400 }
      );
    }

    const tranche = getTranche(trancheMint);
    const excludedVaults = [
      tranche?.dbcPool,
      tranche?.dbcBaseVault,
      tranche?.dammV2Pool,
      tranche?.dammV2BaseVault,
    ].filter((v): v is string => Boolean(v));

    const connection = new Connection(DEVNET_RPC_URL, "confirmed");
    const { holders, snapshotSlot } = await fetchCirculatingHolders(
      connection,
      trancheMint,
      excludedVaults
    );

    const entitlements = computeHolderAllocations(
      holders,
      totalAmount,
      new Set(excludedVaults)
    );
    const manifest = buildMerkleTree(entitlements);

    const existing = listEpochs(trancheMint);
    const nextIndex = existing.length > 0 ? existing[0].epochIndex + 1 : 0;

    const [epochPda] = deriveEpochDistributorPda(
      trancheMintPk,
      authorityPk,
      BigInt(nextIndex)
    );
    const vaultAta = deriveEpochVaultAta(epochPda, usdcMintPk);

    const record: EpochRecord = {
      trancheMint,
      epochIndex: nextIndex,
      authority: authorityPk.toBase58(),
      epochPda: epochPda.toBase58(),
      vaultAta: vaultAta.toBase58(),
      shipmentRef: body.shipmentRef.trim(),
      snapshotSlot,
      totalAmount: totalAmount.toString(),
      rootHex: manifest.rootHex,
      initTxSignature: body.initTxSignature,
      fundTxSignature: body.fundTxSignature,
      createdAt: new Date().toISOString(),
      manifest,
    };

    saveEpoch(record);

    return NextResponse.json(
      {
        epoch: record,
        rootBytes: manifest.rootBytes,
        epochPda: record.epochPda,
        vaultAta: record.vaultAta,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to build epoch snapshot" },
      { status: 400 }
    );
  }
}
