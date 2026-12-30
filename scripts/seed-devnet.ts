import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createMint } from "@solana/spl-token";
import { DEVNET_RPC_URL, USDC_DECIMALS } from "../src/lib/constants";

async function main() {
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const keypairPath = path.join(dataDir, "faucet-keypair.json");
  let authority: Keypair;
  if (fs.existsSync(keypairPath)) {
    authority = Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(fs.readFileSync(keypairPath, "utf8")))
    );
    console.log("Loaded existing faucet authority:", authority.publicKey.toBase58());
  } else {
    authority = Keypair.generate();
    fs.writeFileSync(
      keypairPath,
      JSON.stringify(Array.from(authority.secretKey)),
      "utf8"
    );
    console.log("Generated new faucet authority:", authority.publicKey.toBase58());
  }

  const connection = new Connection(DEVNET_RPC_URL, "confirmed");
  let balance = await connection.getBalance(authority.publicKey);
  console.log(`Current devnet SOL balance: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.2 * LAMPORTS_PER_SOL) {
    console.log("Requesting 1 devnet SOL airdrop...");
    try {
      const sig = await connection.requestAirdrop(
        authority.publicKey,
        1 * LAMPORTS_PER_SOL
      );
      await connection.confirmTransaction(sig, "confirmed");
      balance = await connection.getBalance(authority.publicKey);
      console.log(`Airdrop confirmed. Balance: ${balance / LAMPORTS_PER_SOL} SOL`);
    } catch (err) {
      console.error(
        `Devnet airdrop rate-limited. Send >= 0.2 devnet SOL to ${authority.publicKey.toBase58()} and re-run \`pnpm seed:devnet\`.`
      );
      throw err;
    }
  }

  console.log("Creating 6-decimal Devnet Test USDC (tUSDC) mint...");
  const mint = await createMint(
    connection,
    authority,
    authority.publicKey,
    null,
    USDC_DECIMALS
  );
  console.log("Created tUSDC mint on Solana devnet:", mint.toBase58());

  const envPath = path.join(process.cwd(), ".env.local");
  const envLine = `NEXT_PUBLIC_TEST_USDC_MINT=${mint.toBase58()}\n`;
  if (fs.existsSync(envPath)) {
    const existing = fs.readFileSync(envPath, "utf8");
    const updated = existing.includes("NEXT_PUBLIC_TEST_USDC_MINT=")
      ? existing.replace(/NEXT_PUBLIC_TEST_USDC_MINT=.*/g, envLine.trim())
      : `${existing.trim()}\n${envLine}`;
    fs.writeFileSync(envPath, updated, "utf8");
  } else {
    fs.writeFileSync(envPath, envLine, "utf8");
  }

  console.log("Wrote NEXT_PUBLIC_TEST_USDC_MINT to .env.local.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
