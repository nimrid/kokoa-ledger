import { PublicKey } from "@solana/web3.js";
import { keccak_256 } from "js-sha3";

export interface HolderEntitlement {
  index: number;
  wallet: string;
  tokenBalance: string;
  amount: string;
}

export interface MerkleLeafEntry extends HolderEntitlement {
  proofHex: string[];
}

export interface MerkleManifest {
  rootHex: string;
  rootBytes: number[];
  leaves: MerkleLeafEntry[];
  totalAmount: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/**
 * Matches Anchor program `merkle::compute_leaf`:
 * keccak256(index_le_8 || claimant_pubkey_32 || amount_le_8)
 */
export function computeLeafHash(
  index: number,
  walletBase58: string,
  amount: bigint
): Uint8Array {
  if (index < 0) throw new Error("Leaf index must be non-negative");
  if (amount < 0n) throw new Error("Amount must be non-negative");

  const pubkeyBytes = new PublicKey(walletBase58).toBytes();
  const payload = new Uint8Array(48);
  const view = new DataView(payload.buffer);
  view.setBigUint64(0, BigInt(index), true);
  payload.set(pubkeyBytes, 8);
  view.setBigUint64(40, amount, true);

  return new Uint8Array(keccak_256.arrayBuffer(payload));
}

/**
 * Sorted-pair Keccak-256 parent hash matching Anchor `merkle::hash_pair`.
 */
export function hashPair(a: Uint8Array, b: Uint8Array): Uint8Array {
  const combined = new Uint8Array(64);
  if (compareBytes(a, b) <= 0) {
    combined.set(a, 0);
    combined.set(b, 32);
  } else {
    combined.set(b, 0);
    combined.set(a, 32);
  }
  return new Uint8Array(keccak_256.arrayBuffer(combined));
}

/**
 * Builds a deterministic sorted-pair Keccak-256 Merkle tree and generates proofs
 * for every holder entry.
 */
export function buildMerkleTree(entries: HolderEntitlement[]): MerkleManifest {
  if (entries.length === 0) {
    throw new Error("Cannot build Merkle tree with zero entries");
  }

  const normalized = entries.map((e, i) => ({
    ...e,
    index: e.index ?? i,
  }));

  const leafHashes = normalized.map((e) =>
    computeLeafHash(e.index, e.wallet, BigInt(e.amount))
  );

  const layers: Uint8Array[][] = [leafHashes];
  let current = leafHashes;

  while (current.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(hashPair(current[i], current[i + 1]));
      } else {
        // Carry odd node up unchanged (matches binary promotion without duplicate leaf hashing)
        next.push(current[i]);
      }
    }
    layers.push(next);
    current = next;
  }

  const root = layers[layers.length - 1][0];
  const leaves: MerkleLeafEntry[] = normalized.map((entry, leafIdx) => {
    const proofHex: string[] = [];
    let idx = leafIdx;
    for (let level = 0; level < layers.length - 1; level++) {
      const layer = layers[level];
      const siblingIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
      if (siblingIdx < layer.length) {
        proofHex.push(bytesToHex(layer[siblingIdx]));
      }
      idx = Math.floor(idx / 2);
    }
    return {
      ...entry,
      proofHex,
    };
  });

  const totalAmount = normalized
    .reduce((sum, e) => sum + BigInt(e.amount), 0n)
    .toString();

  return {
    rootHex: bytesToHex(root),
    rootBytes: Array.from(root),
    leaves,
    totalAmount,
  };
}

export function verifyMerkleProof(
  leaf: Uint8Array,
  proof: Uint8Array[],
  root: Uint8Array
): boolean {
  let computed = leaf;
  for (const sibling of proof) {
    computed = hashPair(computed, sibling);
  }
  return bytesToHex(computed) === bytesToHex(root);
}
