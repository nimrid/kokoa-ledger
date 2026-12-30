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
    const tranches = await listTranches();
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

    await saveTranche({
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
    const body = (await request.json()) as Record<string, unknown>;
    const idOrMint = typeof body.idOrMint === "string" ? body.idOrMint : "";
    if (!idOrMint) {
      return NextResponse.json(
        { error: "Missing idOrMint identifier." },
        { status: 400 }
      );
    }

    const safePatch: Record<string, unknown> = {};

    if (body.status === "bonding" || body.status === "graduated") {
      safePatch.status = body.status;
    }

    for (const key of [
      "dammV2Pool",
      "dammV2Position",
      "dammV2PositionNftAccount",
      "dammV2BaseVault",
    ] as const) {
      if (body[key] !== undefined && body[key] !== "") {
        if (typeof body[key] !== "string") {
          return NextResponse.json({ error: `Invalid ${key}` }, { status: 400 });
        }
        new PublicKey(body[key]);
        safePatch[key] = body[key];
      }
    }

    if (body.appendTx && typeof body.appendTx === "object") {
      const txObj = body.appendTx as Record<string, unknown>;
      if (
        typeof txObj.label === "string" &&
        typeof txObj.signature === "string" &&
        typeof txObj.timestamp === "string"
      ) {
        safePatch.appendTx = {
          label: txObj.label,
          signature: txObj.signature,
          timestamp: txObj.timestamp,
        };
      }
    }

    const tranche = await updateTranche(idOrMint, safePatch);
    return NextResponse.json({ tranche });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update tranche" },
      { status: 400 }
    );
  }
}
