import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import {
  listTranches,
  saveTranche,
  updateTranche,
  type TrancheRecord,
} from "@/lib/storage";

export async function GET() {
  try {
    const tranches = listTranches();
    return NextResponse.json({ tranches });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load tranches" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TrancheRecord;
    if (!body?.baseMint || !body?.dbcPool || !body?.dfsVaultPda) {
      return NextResponse.json(
        { error: "Missing required on-chain tranche addresses (baseMint, dbcPool, dfsVaultPda)." },
        { status: 400 }
      );
    }

    // Validate Solana addresses
    new PublicKey(body.baseMint);
    new PublicKey(body.quoteMint);
    new PublicKey(body.dbcPool);
    new PublicKey(body.dfsVaultPda);

    saveTranche({
      ...body,
      id: body.id || `${body.symbol.toLowerCase()}-${body.baseMint.slice(0, 6)}`,
      createdAt: body.createdAt || new Date().toISOString(),
      txSignatures: body.txSignatures ?? [],
    });

    return NextResponse.json({ tranche: body }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid tranche payload" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { idOrMint, ...patch } = body;
    if (!idOrMint) {
      return NextResponse.json(
        { error: "Missing idOrMint identifier." },
        { status: 400 }
      );
    }
    const tranche = updateTranche(idOrMint, patch);
    return NextResponse.json({ tranche });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update tranche" },
      { status: 400 }
    );
  }
}
