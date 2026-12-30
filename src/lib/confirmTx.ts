import type { Connection } from "@solana/web3.js";

/**
 * Confirms a Solana transaction signature using HTTPS polling (`getSignatureStatuses`)
 * instead of WebSocket subscriptions, which frequently time out after 30s on public
 * devnet RPC even when the transaction has already landed and finalized.
 */
export async function confirmSignature(
  connection: Connection,
  signature: string,
  timeoutMs = 60_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const { value } = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const status = value[0];
      if (status) {
        if (status.err) {
          throw new Error(
            `Transaction failed on-chain: ${JSON.stringify(status.err)}`
          );
        }
        if (
          status.confirmationStatus === "confirmed" ||
          status.confirmationStatus === "finalized"
        ) {
          return;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Transaction failed")) {
        throw err;
      }
      // Transient RPC blip — keep polling until deadline
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  throw new Error(
    `Transaction not confirmed within ${Math.round(
      timeoutMs / 1000
    )}s. Check signature ${signature} on Solana Explorer.`
  );
}
