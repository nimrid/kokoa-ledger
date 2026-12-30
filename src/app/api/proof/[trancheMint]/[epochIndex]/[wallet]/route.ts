import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getEpoch, getEpochProof } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ trancheMint: string; epochIndex: string; wallet: string }>;
  }
) {
  try {
    const { trancheMint, epochIndex, wallet } = await context.params;
    let normalizedMint: string;
    let normalizedWallet: string;
    try {
      normalizedMint = new PublicKey(trancheMint).toBase58();
      normalizedWallet = new PublicKey(wallet).toBase58();
    } catch {
      return NextResponse.json(
        { error: "Invalid Base58 trancheMint or wallet address." },
        { status: 400 }
      );
    }

    const idx = Number(epochIndex);
    if (!Number.isInteger(idx) || idx < 0) {
      return NextResponse.json({ error: "Invalid epoch index." }, { status: 400 });
    }

    const epoch = await getEpoch(normalizedMint, idx);
    if (!epoch) {
      return NextResponse.json({ error: "Epoch not found." }, { status: 404 });
    }

    const match = await getEpochProof(normalizedMint, idx, normalizedWallet);
    if (!match) {
      return NextResponse.json({
        eligible: false,
        epochPda: epoch.epochPda,
        vaultAta: epoch.vaultAta,
      });
    }

    return NextResponse.json({
      eligible: true,
      epochPda: epoch.epochPda,
      vaultAta: epoch.vaultAta,
      authority: epoch.authority,
      shipmentRef: epoch.shipmentRef,
      entitlement: {
        index: match.leaf.index,
        wallet: match.leaf.wallet,
        tokenBalance: match.leaf.tokenBalance,
        amount: match.leaf.amount,
      },
      proofHex: match.leaf.proofHex,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch proof" },
      { status: 500 }
    );
  }
}
