import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { DEVNET_RPC_URL } from "@/lib/constants";
import { buildMerkleTree } from "@/lib/merkle";
import {
  computeHolderAllocations,
  fetchCirculatingHolders,
  getDefaultExcludedSnapshotOwners,
} from "@/lib/snapshot";
import {
  getTranche,
  listEpochs,
  saveEpoch,
  type EpochRecord,
} from "@/lib/storage";
import { fetchDbcPoolSummary } from "@/lib/meteora/dbc";
import { fetchDammV2PoolSummary } from "@/lib/meteora/dammv2";
import {
  deriveEpochDistributorPda,
  deriveEpochVaultAta,
} from "@/lib/anchor/distributor";

function parsePublicKeyParam(raw: string): PublicKey | null {
  try {
    return new PublicKey(raw);
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ trancheMint: string }> }
) {
  try {
    const { trancheMint } = await context.params;
    const mintPk = parsePublicKeyParam(trancheMint);
    if (!mintPk) {
      return NextResponse.json(
        { error: "Invalid Base58 trancheMint parameter." },
        { status: 400 }
      );
    }
    const epochs = await listEpochs(mintPk.toBase58());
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
 * fetching live DBC & DAMM v2 vault addresses on-chain + excluding Meteora global
 * pool_authority PDAs so protocol reserves never leak into holder payouts.
 *
 * Pass `commit: false` to preview and build the Merkle root before signing;
 * pass `commit: true` (or `epochRecord` + tx signatures) to persist after on-chain confirmation.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ trancheMint: string }> }
) {
  try {
    const { trancheMint } = await context.params;
    const trancheMintPk = parsePublicKeyParam(trancheMint);
    if (!trancheMintPk) {
      return NextResponse.json(
        { error: "Invalid Base58 trancheMint parameter." },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      authority: string;
      totalAmountAtomic: string;
      shipmentRef: string;
      usdcMint: string;
      commit?: boolean;
      epochRecord?: EpochRecord;
      initTxSignature?: string;
      fundTxSignature?: string;
    };

    // Commit path after on-chain confirmation
    if (body.commit === true && body.epochRecord) {
      if (body.epochRecord.trancheMint !== trancheMintPk.toBase58()) {
        return NextResponse.json(
          { error: "Epoch record trancheMint mismatch." },
          { status: 400 }
        );
      }
      const finalized: EpochRecord = {
        ...body.epochRecord,
        initTxSignature: body.initTxSignature ?? body.epochRecord.initTxSignature,
        fundTxSignature: body.fundTxSignature ?? body.epochRecord.fundTxSignature,
      };
      await saveEpoch(finalized);
      return NextResponse.json({ epoch: finalized }, { status: 201 });
    }

    const authorityPk = new PublicKey(body.authority);
    const usdcMintPk = new PublicKey(body.usdcMint);
    const totalAmount = BigInt(body.totalAmountAtomic);

    const refUtf8Len = Buffer.byteLength(body.shipmentRef?.trim() ?? "", "utf8");
    if (refUtf8Len === 0 || refUtf8Len > 64) {
      return NextResponse.json(
        { error: "shipmentRef must be between 1 and 64 UTF-8 bytes." },
        { status: 400 }
      );
    }

    const tranche = await getTranche(trancheMintPk.toBase58());
    if (!tranche) {
      return NextResponse.json(
        { error: "Tranche not found in registry; refusing unguarded snapshot." },
        { status: 404 }
      );
    }

    // Fetch live on-chain DBC & DAMM v2 base vaults to guarantee zero LP reserve leakage
    const [liveDbc, liveDamm] = await Promise.all([
      fetchDbcPoolSummary(tranche.dbcPool),
      tranche.dammV2Pool
        ? fetchDammV2PoolSummary(tranche.dammV2Pool)
        : Promise.resolve(null),
    ]);

    const excludedVaults = [
      ...getDefaultExcludedSnapshotOwners(),
      tranche.dbcPool,
      tranche.dbcBaseVault,
      liveDbc?.baseVault,
      tranche.dammV2Pool,
      tranche.dammV2BaseVault,
      liveDamm?.tokenAVault,
    ].filter((v): v is string => Boolean(v));

    const connection = new Connection(DEVNET_RPC_URL, "confirmed");
    const { holders, snapshotSlot } = await fetchCirculatingHolders(
      connection,
      trancheMintPk.toBase58(),
      excludedVaults
    );

    const entitlements = computeHolderAllocations(
      holders,
      totalAmount,
      new Set(excludedVaults)
    );
    const manifest = buildMerkleTree(entitlements);

    const existing = await listEpochs(trancheMintPk.toBase58());
    const nextIndex = existing.length > 0 ? existing[0].epochIndex + 1 : 0;

    const [epochPda] = deriveEpochDistributorPda(
      trancheMintPk,
      authorityPk,
      BigInt(nextIndex)
    );
    const vaultAta = deriveEpochVaultAta(epochPda, usdcMintPk);

    const record: EpochRecord = {
      trancheMint: trancheMintPk.toBase58(),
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

    if (body.commit !== false) {
      await saveEpoch(record);
    }

    return NextResponse.json(
      {
        epoch: record,
        rootBytes: manifest.rootBytes,
        epochPda: record.epochPda,
        vaultAta: record.vaultAta,
      },
      { status: body.commit === false ? 200 : 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to build epoch snapshot" },
      { status: 400 }
    );
  }
}
