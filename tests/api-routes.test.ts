import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@solana/web3.js";
import { GET as getTranches, POST as postTranche, PATCH as patchTranche } from "@/app/api/tranches/route";
import { GET as getProof } from "@/app/api/proof/[trancheMint]/[epochIndex]/[wallet]/route";
import { saveEpoch } from "@/lib/storage";
import { buildMerkleTree } from "@/lib/merkle";

const DATA_DIR = path.join(process.cwd(), "data");
const TRANCHES_FILE = path.join(DATA_DIR, "tranches.json");

describe("Kokoa Ledger API Routes", () => {
  const testMint = Keypair.generate().publicKey.toBase58();
  const testHolder = Keypair.generate().publicKey.toBase58();
  const unknownWallet = Keypair.generate().publicKey.toBase58();

  afterEach(() => {
    const epochFile = path.join(DATA_DIR, "epochs", `${testMint}-0.json`);
    if (fs.existsSync(epochFile)) fs.unlinkSync(epochFile);
    if (fs.existsSync(TRANCHES_FILE)) {
      const list = JSON.parse(fs.readFileSync(TRANCHES_FILE, "utf8")) as Array<{ baseMint: string }>;
      const filtered = list.filter((t) => t.baseMint !== testMint);
      fs.writeFileSync(TRANCHES_FILE, JSON.stringify(filtered, null, 2), "utf8");
    }
  });

  it("creates, lists, and patches a devnet tranche record", async () => {
    const payload = {
      id: `test-${testMint.slice(0, 6)}`,
      symbol: "ONDO-27A",
      name: "Ondo Origin Cacao Co-op — Main Crop 2027",
      coopName: "Ondo Origin Cacao Cooperative",
      origin: "Idanre & Ile-Oluji, Ondo State, Nigeria",
      volumeMt: 45,
      grade: "Grade-1 Fermented Specialty",
      harvestWindow: "Oct 2026 – Feb 2027",
      baseMint: testMint,
      quoteMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      quoteSymbol: "USDC",
      dbcConfig: Keypair.generate().publicKey.toBase58(),
      dbcPool: Keypair.generate().publicKey.toBase58(),
      dbcBaseVault: Keypair.generate().publicKey.toBase58(),
      dfsVaultPda: Keypair.generate().publicKey.toBase58(),
      dfsBasePubkey: Keypair.generate().publicKey.toBase58(),
      holderPoolAuthority: Keypair.generate().publicKey.toBase58(),
      migrationQuoteThresholdUsdc: 500,
      migrationFeePercent: 25,
      status: "bonding",
      recipients: [
        { label: "Co-op Ops", address: Keypair.generate().publicKey.toBase58(), shareBps: 4000 },
        { label: "Holder Pool", address: Keypair.generate().publicKey.toBase58(), shareBps: 6000, isHolderPool: true },
      ],
      txSignatures: [],
      createdAt: new Date().toISOString(),
    };

    const postRes = await postTranche(
      new Request("http://localhost/api/tranches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    );
    expect(postRes.status).toBe(201);

    const getRes = await getTranches();
    const getBody = (await getRes.json()) as { tranches: Array<{ baseMint: string }> };
    expect(getBody.tranches.some((t) => t.baseMint === testMint)).toBe(true);

    const dammPool = Keypair.generate().publicKey.toBase58();
    const patchRes = await patchTranche(
      new Request("http://localhost/api/tranches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idOrMint: testMint,
          status: "graduated",
          dammV2Pool: dammPool,
          appendTx: {
            label: "Manual DAMM v2 Migration",
            signature: "5FakeDevnetSig11111111111111111111111111111111",
            timestamp: new Date().toISOString(),
          },
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { tranche: { status: string; dammV2Pool: string; txSignatures: unknown[] } };
    expect(patched.tranche.status).toBe("graduated");
    expect(patched.tranche.dammV2Pool).toBe(dammPool);
    expect(patched.tranche.txSignatures).toHaveLength(1);
  });

  it("returns valid Merkle proof for snapshotted holder and eligible=false for unknown wallet", async () => {
    const manifest = buildMerkleTree([
      { index: 0, wallet: testHolder, tokenBalance: "1000000", amount: "250000000" },
    ]);
    await saveEpoch({
      trancheMint: testMint,
      epochIndex: 0,
      authority: Keypair.generate().publicKey.toBase58(),
      epochPda: Keypair.generate().publicKey.toBase58(),
      vaultAta: Keypair.generate().publicKey.toBase58(),
      shipmentRef: "BL-ONDO-2027-01",
      snapshotSlot: 123456,
      totalAmount: "250000000",
      rootHex: manifest.rootHex,
      createdAt: new Date().toISOString(),
      manifest,
    });

    const eligibleRes = await getProof(
      new Request(`http://localhost/api/proof/${testMint}/0/${testHolder}`),
      { params: Promise.resolve({ trancheMint: testMint, epochIndex: "0", wallet: testHolder }) }
    );
    expect(eligibleRes.status).toBe(200);
    const eligibleBody = (await eligibleRes.json()) as { eligible: boolean; entitlement: { amount: string } };
    expect(eligibleBody.eligible).toBe(true);
    expect(eligibleBody.entitlement.amount).toBe("250000000");

    const ineligibleRes = await getProof(
      new Request(`http://localhost/api/proof/${testMint}/0/${unknownWallet}`),
      { params: Promise.resolve({ trancheMint: testMint, epochIndex: "0", wallet: unknownWallet }) }
    );
    expect(ineligibleRes.status).toBe(200);
    const ineligibleBody = (await ineligibleRes.json()) as { eligible: boolean };
    expect(ineligibleBody.eligible).toBe(false);
  });
});
