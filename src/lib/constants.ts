import { PublicKey } from "@solana/web3.js";

export const DEVNET_RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";

// Verified live & executable on Solana Devnet (2026-12-29)
export const DBC_PROGRAM_ID = new PublicKey(
  "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN"
);
export const DFS_PROGRAM_ID = new PublicKey(
  "dfsdo2UqvwfN8DuUVrMRNfQe11VaiNoKcMqLHVvDPzh"
);
export const DAMM_V2_PROGRAM_ID = new PublicKey(
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG"
);
export const DBC_POOL_AUTHORITY = new PublicKey(
  "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM"
);
export const DBC_EVENT_AUTHORITY = new PublicKey(
  "8Ks12pbrD6PXxfty1hVQiE9sc289zgU1zHkvXhrSdriF"
);
export const DAMM_V2_POOL_AUTHORITY = new PublicKey(
  "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC"
);
export const CIRCLE_DEVNET_USDC_MINT = new PublicKey(
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
);

export const TEST_USDC_MINT_ADDRESS =
  process.env.NEXT_PUBLIC_TEST_USDC_MINT || "";

export const COCOA_DISTRIBUTOR_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_COCOA_DISTRIBUTOR_PROGRAM_ID ||
    "6TzRMAP9mbSCuewqJDyryNuTqfDhXQdYNLnMcpaaz2AP"
);

export const USDC_DECIMALS = 6;
export const TRANCHE_TOKEN_DECIMALS = 6;

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function explorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length <= chars * 2 + 2) return address;
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function formatUsdc(atomic: bigint | string | number, decimals = 2): string {
  const num =
    typeof atomic === "bigint"
      ? Number(atomic) / 10 ** USDC_DECIMALS
      : typeof atomic === "string"
        ? Number(atomic) / 10 ** USDC_DECIMALS
        : atomic;
  if (!Number.isFinite(num)) return "0.00";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
