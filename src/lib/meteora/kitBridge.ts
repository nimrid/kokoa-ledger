import {
  AccountRole,
  createNoopSigner,
  createSolanaRpc,
  address,
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { DEVNET_RPC_URL } from "@/lib/constants";

export function createKitRpc(rpcUrl = DEVNET_RPC_URL) {
  return createSolanaRpc(rpcUrl);
}

export function toKitAddress(key: PublicKey | string): Address {
  return address(typeof key === "string" ? key : key.toBase58());
}

export function toKitSigner(key: PublicKey | string): TransactionSigner {
  return createNoopSigner(toKitAddress(key));
}

/**
 * Converts a @solana/kit v2+ Instruction into a @solana/web3.js v1 TransactionInstruction
 * so it can be signed and submitted seamlessly via @solana/wallet-adapter-react.
 */
export function kitInstructionToWeb3(ix: Instruction): TransactionInstruction {
  const keys = (ix.accounts ?? []).map((acct) => {
    const role = acct.role;
    const isSigner =
      role === AccountRole.READONLY_SIGNER ||
      role === AccountRole.WRITABLE_SIGNER;
    const isWritable =
      role === AccountRole.WRITABLE ||
      role === AccountRole.WRITABLE_SIGNER;
    return {
      pubkey: new PublicKey(acct.address),
      isSigner,
      isWritable,
    };
  });

  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys,
    data: ix.data ? Buffer.from(ix.data) : Buffer.alloc(0),
  });
}

export function kitInstructionsToWeb3Tx(
  instructions: readonly Instruction[]
): Transaction {
  const tx = new Transaction();
  for (const ix of instructions) {
    tx.add(kitInstructionToWeb3(ix));
  }
  return tx;
}
