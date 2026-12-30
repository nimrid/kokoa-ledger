import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { DEVNET_RPC_URL, TEST_USDC_MINT_ADDRESS, USDC_DECIMALS } from "@/lib/constants";

const COOLDOWN_MS = 60_000;
const FAUCET_AMOUNT_USDC = 250;
const lastClaimByWallet = new Map<string, number>();

function loadFaucetKeypair(): Keypair | null {
  const secretEnv = process.env.FAUCET_KEYPAIR_JSON;
  if (secretEnv) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secretEnv)));
  }
  const filePath = path.join(process.cwd(), "data", "faucet-keypair.json");
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, "utf8");
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { wallet?: string };
    if (!body?.wallet) {
      return NextResponse.json(
        { error: "Wallet public key is required." },
        { status: 400 }
      );
    }

    const recipient = new PublicKey(body.wallet);
    const key = recipient.toBase58();
    const now = Date.now();
    const last = lastClaimByWallet.get(key) ?? 0;
    if (now - last < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
      return NextResponse.json(
        { error: `Faucet cooldown active. Try again in ${waitSec}s.` },
        { status: 429 }
      );
    }

    if (!TEST_USDC_MINT_ADDRESS) {
      return NextResponse.json(
        {
          error:
            "Test USDC mint is not initialized yet. Run `pnpm seed:devnet` with a funded devnet SOL keypair, or use Circle Devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`).",
        },
        { status: 503 }
      );
    }

    const faucetAuthority = loadFaucetKeypair();
    if (!faucetAuthority) {
      return NextResponse.json(
        { error: "Faucet authority keypair missing. Run `pnpm seed:devnet` first." },
        { status: 503 }
      );
    }

    const connection = new Connection(DEVNET_RPC_URL, "confirmed");
    const mintPk = new PublicKey(TEST_USDC_MINT_ADDRESS);

    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      faucetAuthority,
      mintPk,
      recipient
    );

    const amountAtomic = BigInt(FAUCET_AMOUNT_USDC) * BigInt(10 ** USDC_DECIMALS);
    const signature = await mintTo(
      connection,
      faucetAuthority,
      mintPk,
      ata.address,
      faucetAuthority,
      amountAtomic
    );

    lastClaimByWallet.set(key, now);

    return NextResponse.json({
      signature,
      amount: FAUCET_AMOUNT_USDC,
      mint: TEST_USDC_MINT_ADDRESS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Faucet mint failed" },
      { status: 500 }
    );
  }
}
