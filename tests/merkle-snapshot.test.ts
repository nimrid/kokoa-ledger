import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { keccak_256 } from "js-sha3";
import {
  buildMerkleTree,
  computeLeafHash,
  verifyMerkleProof,
} from "@/lib/merkle";
import { computeHolderAllocations } from "@/lib/snapshot";

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

describe("Keccak-256 Merkle Tree (cross-compatible with Anchor program)", () => {
  it("matches exact Rust solana_keccak_hasher leaf vector", () => {
    const claimantBytes = new Uint8Array(32).fill(1);
    const claimant = new PublicKey(claimantBytes).toBase58();
    const leaf = computeLeafHash(0, claimant, 1_000_000n);

    // Exact byte layout: index (u64 LE) || claimant (32 bytes) || amount (u64 LE)
    const buf = new Uint8Array(48);
    const view = new DataView(buf.buffer);
    view.setBigUint64(0, 0n, true);
    buf.set(claimantBytes, 8);
    view.setBigUint64(40, 1_000_000n, true);
    const expected = new Uint8Array(keccak_256.arrayBuffer(buf));

    expect(Buffer.from(leaf).toString("hex")).toBe(
      Buffer.from(expected).toString("hex")
    );
  });

  it("builds and verifies proofs for 1, 2, 3, and 7 holders and rejects tampered amounts", () => {
    for (const count of [1, 2, 3, 7]) {
      const entries = Array.from({ length: count }, (_, idx) => ({
        index: idx,
        wallet: new PublicKey(new Uint8Array(32).fill(idx + 1)).toBase58(),
        tokenBalance: String((idx + 1) * 100_000),
        amount: String((idx + 1) * 250_000),
      }));

      const manifest = buildMerkleTree(entries);
      const rootBytes = hexToBytes(manifest.rootHex);
      expect(manifest.leaves).toHaveLength(count);

      for (const leafEntry of manifest.leaves) {
        const leafHash = computeLeafHash(
          leafEntry.index,
          leafEntry.wallet,
          BigInt(leafEntry.amount)
        );
        const proofBytes = leafEntry.proofHex.map(hexToBytes);
        expect(verifyMerkleProof(leafHash, proofBytes, rootBytes)).toBe(true);

        // Tampered amount must fail
        const badLeaf = computeLeafHash(
          leafEntry.index,
          leafEntry.wallet,
          BigInt(leafEntry.amount) + 1n
        );
        expect(verifyMerkleProof(badLeaf, proofBytes, rootBytes)).toBe(false);
      }
    }
  });
});

describe("Pro-Rata Holder Snapshot Allocator", () => {
  const walletA = new PublicKey(new Uint8Array(32).fill(11)).toBase58();
  const walletB = new PublicKey(new Uint8Array(32).fill(12)).toBase58();
  const walletC = new PublicKey(new Uint8Array(32).fill(13)).toBase58();
  const dbcVault = new PublicKey(new Uint8Array(32).fill(99)).toBase58();
  const dammVault = new PublicKey(new Uint8Array(32).fill(98)).toBase58();

  it("excludes protocol pool vaults and zero balances, and preserves exact sum invariant", () => {
    const allocations = computeHolderAllocations(
      [
        { wallet: dbcVault, balance: 500_000_000n },
        { wallet: dammVault, balance: 250_000_000n },
        { wallet: walletA, balance: 1n },
        { wallet: walletB, balance: 1n },
        { wallet: walletC, balance: 1n },
        { wallet: new PublicKey(new Uint8Array(32).fill(14)).toBase58(), balance: 0n },
      ],
      1_000_000n, // 1.000000 USDC split 3 ways -> 333333 each + 1 dust to largest
      new Set([dbcVault, dammVault])
    );

    expect(allocations).toHaveLength(3);
    expect(allocations.map((a) => a.wallet)).not.toContain(dbcVault);
    expect(allocations.map((a) => a.wallet)).not.toContain(dammVault);

    const totalAllocated = allocations.reduce(
      (sum, a) => sum + BigInt(a.amount),
      0n
    );
    expect(totalAllocated).toBe(1_000_000n);
  });

  it("throws when zero circulating holders remain after excluding protocol vaults", () => {
    expect(() =>
      computeHolderAllocations(
        [{ wallet: dbcVault, balance: 1_000_000n }],
        500_000n,
        new Set([dbcVault])
      )
    ).toThrow(/no circulating holders/i);
  });
});
