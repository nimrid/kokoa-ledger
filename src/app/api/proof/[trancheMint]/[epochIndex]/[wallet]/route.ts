import { NextResponse } from "next/server";
import { getEpoch, getEpochProof } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ trancheMint: string; epochIndex: string; wallet: string }>;
  }
) {
  try {
    const { trancheMint, epochIndex, wallet } = await context.params;
    const idx = Number(epochIndex);
    if (!Number.isInteger(idx) || idx < 0) {
      return NextResponse.json({ error: "Invalid epoch index." }, { status: 400 });
    }

    const epoch = getEpoch(trancheMint, idx);
    if (!epoch) {
      return NextResponse.json({ error: "Epoch not found." }, { status: 404 });
    }

    const match = getEpochProof(trancheMint, idx, wallet);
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
