import { PublicKey, Transaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { CpAmm } from "@meteora-ag/cp-amm-sdk";
import {
  createKitRpc,
  kitInstructionsToWeb3Tx,
  toKitAddress,
  toKitSigner,
} from "./kitBridge";
import {
  DEVNET_RPC_URL,
  TRANCHE_TOKEN_DECIMALS,
  USDC_DECIMALS,
} from "@/lib/constants";

export interface DammV2PoolSummary {
  poolAddress: string;
  tokenAMint: string;
  tokenBMint: string;
  tokenAVault: string;
  tokenBVault: string;
  liquidity: bigint;
  sqrtPrice: bigint;
}

export function getDammV2Client(rpcUrl = DEVNET_RPC_URL) {
  return new CpAmm(createKitRpc(rpcUrl));
}

export async function fetchDammV2PoolSummary(
  poolAddress: string,
  rpcUrl = DEVNET_RPC_URL
): Promise<DammV2PoolSummary | null> {
  const cpAmm = getDammV2Client(rpcUrl);
  try {
    const state = await cpAmm.fetchPoolState(toKitAddress(poolAddress));
    if (!state) return null;
    return {
      poolAddress,
      tokenAMint: String(state.tokenAMint),
      tokenBMint: String(state.tokenBMint),
      tokenAVault: String(state.tokenAVault),
      tokenBVault: String(state.tokenBVault),
      liquidity: BigInt(state.liquidity),
      sqrtPrice: BigInt(state.sqrtPrice),
    };
  } catch {
    return null;
  }
}

export function normalizeDammV2SlippageBps(slippageBps?: number): number {
  if (slippageBps === undefined || !Number.isFinite(slippageBps) || slippageBps < 0) {
    return 100;
  }
  return Math.round(slippageBps);
}

export async function getDammV2SwapQuote(params: {
  poolAddress: string;
  inputTokenMint: string;
  amountIn: bigint;
  slippageBps?: number;
  rpcUrl?: string;
}): Promise<{
  outputAmount: bigint;
  minimumAmountOut: bigint;
  totalFee: bigint;
}> {
  const rpc = createKitRpc(params.rpcUrl ?? DEVNET_RPC_URL);
  const cpAmm = new CpAmm(rpc);
  const poolState = await cpAmm.fetchPoolState(toKitAddress(params.poolAddress));
  const currentSlot = await rpc.getSlot().send();
  const currentTime = BigInt(Math.floor(Date.now() / 1000));

  const quote = cpAmm.getQuote({
    inAmount: params.amountIn,
    inputTokenMint: toKitAddress(params.inputTokenMint),
    slippage: normalizeDammV2SlippageBps(params.slippageBps),
    poolState,
    currentTime,
    currentSlot,
    tokenADecimal: TRANCHE_TOKEN_DECIMALS,
    tokenBDecimal: USDC_DECIMALS,
  });

  return {
    outputAmount: BigInt(quote.swapOutAmount),
    minimumAmountOut: BigInt(quote.minSwapOutAmount),
    totalFee: BigInt(quote.totalFee),
  };
}

export async function buildDammV2SwapTx(params: {
  payer: PublicKey;
  poolAddress: string;
  inputTokenMint: string;
  outputTokenMint: string;
  amountIn: bigint;
  minimumAmountOut: bigint;
  rpcUrl?: string;
}): Promise<Transaction> {
  const cpAmm = getDammV2Client(params.rpcUrl);
  const poolState = await cpAmm.fetchPoolState(toKitAddress(params.poolAddress));
  const tokenProgramAddr = toKitAddress(TOKEN_PROGRAM_ID);

  const builder = cpAmm.swap({
    payer: toKitSigner(params.payer),
    pool: toKitAddress(params.poolAddress),
    inputTokenMint: toKitAddress(params.inputTokenMint),
    outputTokenMint: toKitAddress(params.outputTokenMint),
    amountIn: params.amountIn,
    minimumAmountOut: params.minimumAmountOut,
    tokenAMint: poolState.tokenAMint,
    tokenBMint: poolState.tokenBMint,
    tokenAVault: poolState.tokenAVault,
    tokenBVault: poolState.tokenBVault,
    tokenAProgram: tokenProgramAddr,
    tokenBProgram: tokenProgramAddr,
    referralTokenAccount: null,
  });

  const built = await builder;
  const ixs = Array.isArray(built)
    ? built
    : "instructions" in built
      ? built.instructions
      : [];
  return kitInstructionsToWeb3Tx(ixs);
}
