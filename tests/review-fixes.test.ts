import { describe, expect, it } from "vitest";
import { Connection, Keypair } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import {
  buildTransferPositionNftToDfsTx,
  buildPartnerDbcMigrationFeePayload,
} from "@/lib/meteora/dfs";
import { getDefaultExcludedSnapshotOwners } from "@/lib/snapshot";
import { normalizeDammV2SlippageBps } from "@/lib/meteora/dammv2";
import { GET as getEpochs } from "@/app/api/epochs/[trancheMint]/route";
import { GET as getProof } from "@/app/api/proof/[trancheMint]/[epochIndex]/[wallet]/route";
import { PATCH as patchTranche, POST as postTranche } from "@/app/api/tranches/route";

describe("Final Review Regression Tests (Critical #1-#3 & Important #1-#3)", () => {
  it("Critical #1: builds Token-2022 SetAuthority tx to transfer DAMM v2 position NFT to DFS PDA", () => {
    const posNft = Keypair.generate().publicKey;
    const owner = Keypair.generate().publicKey;
    const dfsVault = Keypair.generate().publicKey;
    const tx = buildTransferPositionNftToDfsTx({
      positionNftAccount: posNft,
      currentOwner: owner,
      dfsVaultPda: dfsVault,
    });
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.equals(TOKEN_2022_PROGRAM_ID)).toBe(true);
  });

  it("Critical #2: builds partner DBC withdraw_migration_fee payload with flag=0 (bypassing DFS SDK v1.1.0 inverted isPartner bug)", () => {
    const payload = buildPartnerDbcMigrationFeePayload();
    expect(payload.length).toBe(9);
    // withdraw_migration_fee discriminator + flag = 0 (partner)
    expect(Array.from(payload.subarray(0, 8))).toEqual([
      237, 142, 45, 23, 129, 6, 222, 162,
    ]);
    expect(payload[8]).toBe(0);
  });

  it("Critical #3: always excludes global DBC and DAMM v2 pool_authority PDAs from holder snapshots", () => {
    const excluded = getDefaultExcludedSnapshotOwners();
    expect(excluded).toContain("FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM");
    expect(excluded).toContain("HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC");
  });

  it("Important #1: preserves basis points (100 bps = 1.0%) for DAMM v2 cpAmm.getQuote without 100x division", () => {
    expect(normalizeDammV2SlippageBps(100)).toBe(100);
    expect(normalizeDammV2SlippageBps(undefined)).toBe(100);
  });

  it("Important #3: rejects invalid Base58 trancheMint on GET /api/epochs and GET /api/proof", async () => {
    const epRes = await getEpochs(
      new Request("http://localhost/api/epochs/../../etc/passwd"),
      { params: Promise.resolve({ trancheMint: "../../etc/passwd" }) }
    );
    expect(epRes.status).toBe(400);

    const proofRes = await getProof(
      new Request("http://localhost/api/proof/not-a-pubkey/0/abc"),
      {
        params: Promise.resolve({
          trancheMint: "not-a-pubkey",
          epochIndex: "0",
          wallet: "abc",
        }),
      }
    );
    expect(proofRes.status).toBe(400);
  });

  it("Important #3: rejects invalid Solana addresses and blocks mutating immutable fields in PATCH /api/tranches", async () => {
    const mint = Keypair.generate().publicKey.toBase58();
    const originalDfs = Keypair.generate().publicKey.toBase58();
    await postTranche(
      new Request("http://localhost/api/tranches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: `guard-${mint.slice(0, 6)}`,
          symbol: "GUARD",
          name: "Guard Test",
          coopName: "Coop",
          origin: "Ondo",
          volumeMt: 10,
          grade: "G1",
          harvestWindow: "2027",
          baseMint: mint,
          quoteMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
          quoteSymbol: "USDC",
          dbcConfig: Keypair.generate().publicKey.toBase58(),
          dbcPool: Keypair.generate().publicKey.toBase58(),
          dbcBaseVault: Keypair.generate().publicKey.toBase58(),
          dfsVaultPda: originalDfs,
          dfsBasePubkey: Keypair.generate().publicKey.toBase58(),
          holderPoolAuthority: Keypair.generate().publicKey.toBase58(),
          migrationQuoteThresholdUsdc: 500,
          migrationFeePercent: 25,
          status: "bonding",
          recipients: [],
          txSignatures: [],
          createdAt: new Date().toISOString(),
        }),
      })
    );

    // Invalid dammV2Pool address must return 400
    const badRes = await patchTranche(
      new Request("http://localhost/api/tranches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idOrMint: mint, dammV2Pool: "not-a-pubkey" }),
      })
    );
    expect(badRes.status).toBe(400);

    // Attempting to overwrite immutable dfsVaultPda must be ignored
    const immutableRes = await patchTranche(
      new Request("http://localhost/api/tranches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idOrMint: mint,
          dfsVaultPda: Keypair.generate().publicKey.toBase58(),
        }),
      })
    );
    const body = (await immutableRes.json()) as { tranche: { dfsVaultPda: string } };
    expect(body.tranche.dfsVaultPda).toBe(originalDfs);
  });
});

// Keep Connection imported so unused check stays clean if extended
void Connection;
