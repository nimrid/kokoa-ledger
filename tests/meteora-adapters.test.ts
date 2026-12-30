import { describe, expect, it } from "vitest";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  validateDfsRecipients,
  buildClaimUserFeeTx,
} from "@/lib/meteora/dfs";
import { resolveSwapVenue } from "@/lib/meteora/dbc";
import {
  deriveEpochDistributorPda,
  deriveClaimStatusPda,
} from "@/lib/anchor/distributor";

describe("Meteora DFS Adapter Validation & Checkpoint Guard", () => {
  const w1 = Keypair.generate().publicKey.toBase58();
  const w2 = Keypair.generate().publicKey.toBase58();
  const w3 = Keypair.generate().publicKey.toBase58();
  const w4 = Keypair.generate().publicKey.toBase58();
  const w5 = Keypair.generate().publicKey.toBase58();
  const w6 = Keypair.generate().publicKey.toBase58();

  it("accepts valid 2 to 5 unique non-default recipients summing to 10,000 bps", () => {
    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 4000 },
        { address: w2, shareBps: 6000 },
      ])
    ).not.toThrow();

    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 2500 },
        { address: w2, shareBps: 1000 },
        { address: w3, shareBps: 500 },
        { address: w4, shareBps: 5000 },
        { address: w5, shareBps: 1000 },
      ])
    ).not.toThrow();
  });

  it("rejects <2 or >5 recipients", () => {
    expect(() =>
      validateDfsRecipients([{ address: w1, shareBps: 10000 }])
    ).toThrow(/between 2 and 5/i);

    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 2000 },
        { address: w2, shareBps: 2000 },
        { address: w3, shareBps: 2000 },
        { address: w4, shareBps: 2000 },
        { address: w5, shareBps: 1000 },
        { address: w6, shareBps: 1000 },
      ])
    ).toThrow(/between 2 and 5/i);
  });

  it("rejects duplicate recipient addresses, default pubkey, zero shares, and sum != 10,000", () => {
    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 5000 },
        { address: w1, shareBps: 5000 },
      ])
    ).toThrow(/duplicate/i);

    expect(() =>
      validateDfsRecipients([
        { address: SystemProgram.programId.toBase58(), shareBps: 5000 },
        { address: w2, shareBps: 5000 },
      ])
    ).toThrow(/default/i);

    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 0 },
        { address: w2, shareBps: 10000 },
      ])
    ).toThrow(/greater than zero/i);

    expect(() =>
      validateDfsRecipients([
        { address: w1, shareBps: 5000 },
        { address: w2, shareBps: 4000 },
      ])
    ).toThrow(/10,000/i);
  });

  it("blocks DFS claim transaction when feeUnclaimed === 0n to prevent checkpoint burn", async () => {
    const conn = new Connection("https://api.devnet.solana.com");
    await expect(
      buildClaimUserFeeTx({
        connection: conn,
        feeVault: Keypair.generate().publicKey,
        user: Keypair.generate().publicKey,
        payer: Keypair.generate().publicKey,
        feeUnclaimed: 0n,
      })
    ).rejects.toThrow(/no claimable balance/i);
  });
});

describe("DBC -> DAMM v2 Swap Venue Router", () => {
  it("routes to DBC while bonding, needs_migration when curve complete, and damm_v2 once graduated", () => {
    expect(
      resolveSwapVenue({
        isMigrated: false,
        curveComplete: false,
        hasDammV2Pool: false,
      })
    ).toBe("dbc");

    expect(
      resolveSwapVenue({
        isMigrated: false,
        curveComplete: true,
        hasDammV2Pool: false,
      })
    ).toBe("needs_migration");

    expect(
      resolveSwapVenue({
        isMigrated: true,
        curveComplete: true,
        hasDammV2Pool: true,
      })
    ).toBe("damm_v2");
  });
});

describe("Anchor Distributor PDA Derivation", () => {
  it("derives distinct epoch PDAs for different authorities on the same tranche & epochIndex", () => {
    const mint = Keypair.generate().publicKey;
    const issuer = Keypair.generate().publicKey;
    const stranger = Keypair.generate().publicKey;

    const [pdaA] = deriveEpochDistributorPda(mint, issuer, 0n);
    const [pdaB] = deriveEpochDistributorPda(mint, stranger, 0n);
    expect(pdaA.toBase58()).not.toBe(pdaB.toBase58());

    const claimant = Keypair.generate().publicKey;
    const [claimPda] = deriveClaimStatusPda(pdaA, claimant);
    expect(PublicKey.isOnCurve(claimPda.toBytes())).toBe(false);
  });
});
