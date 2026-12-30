import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  DynamicBondingCurveClient,
  buildCurveWithMarketCap,
  ActivationType,
  BaseFeeMode,
  CollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  TokenDecimal,
  TokenType,
  TokenAuthorityOption,
  MigratedCollectFeeMode,
  DammV2DynamicFeeMode,
  getCurrentPoint,
  deriveDbcPoolAddress,
  deriveDbcTokenVaultAddress,
  DAMM_V2_MIGRATION_FEE_ADDRESS,
} from "@meteora-ag/dynamic-bonding-curve-sdk";
import {
  createKitRpc,
  kitInstructionsToWeb3Tx,
  toKitAddress,
  toKitSigner,
} from "./kitBridge";
import { DEVNET_RPC_URL } from "@/lib/constants";

export type SwapVenue = "dbc" | "needs_migration" | "damm_v2";

export function resolveSwapVenue(poolState: {
  isMigrated: boolean;
  curveComplete: boolean;
  hasDammV2Pool: boolean;
}): SwapVenue {
  if (poolState.isMigrated && poolState.hasDammV2Pool) return "damm_v2";
  if (poolState.curveComplete || poolState.isMigrated) return "needs_migration";
  return "dbc";
}

export interface DbcPoolSummary {
  poolAddress: string;
  configAddress: string;
  baseMint: string;
  quoteMint: string;
  baseVault: string;
  quoteVault: string;
  baseReserve: bigint;
  quoteReserve: bigint;
  migrationQuoteThreshold: bigint;
  progressPercent: number;
  isMigrated: boolean;
  curveComplete: boolean;
  partnerQuoteFee: bigint;
  creatorQuoteFee: bigint;
  sqrtPrice: bigint;
}

export function getDbcClient(rpcUrl = DEVNET_RPC_URL) {
  return new DynamicBondingCurveClient(createKitRpc(rpcUrl));
}

export interface LaunchTrancheParams {
  payer: PublicKey;
  creator: PublicKey;
  quoteMint: PublicKey;
  dfsVaultPda: PublicKey;
  name: string;
  symbol: string;
  uri: string;
  totalSupplyTokens: number;
  initialMarketCapUsdc: number;
  migrationMarketCapUsdc: number;
  migrationFeePercent: number;
  baseFeeBps?: number;
  rpcUrl?: string;
}

/**
 * Builds the Meteora DBC config + virtual pool launch transaction:
 * - CollectFeeMode.QuoteToken (USDC only, matching single-mint DFS vault)
 * - creatorTradingFeePercentage = 0 (100% of non-protocol fees -> feeClaimer = dfsVaultPda)
 * - Fixed Scheduler base fee (BaseFeeMode.FeeSchedulerLinear, never deprecated RateLimiter)
 * - MigrationOption.MET_DAMM_V2 with MigratedCollectFeeMode.QuoteToken (USDC only)
 * - Configurable migrationFeePercent for upfront co-op working capital release
 */
export async function buildLaunchDbcTrancheTx(
  params: LaunchTrancheParams
): Promise<{
  tx: Transaction;
  configKeypair: Keypair;
  baseMintKeypair: Keypair;
  poolAddress: PublicKey;
  baseVaultAddress: PublicKey;
}> {
  const client = getDbcClient(params.rpcUrl);
  const configKeypair = Keypair.generate();
  const baseMintKeypair = Keypair.generate();

  const feeBps = params.baseFeeBps ?? 100; // 1.00% default trading fee
  const migFeePct = Math.max(0, Math.min(50, Math.round(params.migrationFeePercent)));

  const curveConfig = buildCurveWithMarketCap({
    initialMarketCap: params.initialMarketCapUsdc,
    migrationMarketCap: params.migrationMarketCapUsdc,
    activationType: ActivationType.Slot,
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: 6,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: params.totalSupplyTokens,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: {
          startingFeeBps: feeBps,
          endingFeeBps: feeBps,
          numberOfPeriod: 0,
          totalDuration: 0,
        },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: 0,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.FixedBps100,
      migrationFee: {
        feePercentage: migFeePct,
        creatorFeePercentage: 0,
      },
      migratedPoolFee: {
        collectFeeMode: MigratedCollectFeeMode.QuoteToken,
        dynamicFee: DammV2DynamicFeeMode.Disabled,
        poolFeeBps: 100,
      },
    },
    liquidityDistribution: {
      partnerPermanentLockedLiquidityPercentage: 100,
      partnerLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 0,
      creatorLiquidityPercentage: 0,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0,
      numberOfVestingPeriod: 0,
      cliffUnlockAmount: 0,
      totalVestingDuration: 0,
      cliffDurationFromMigrationTime: 0,
    },
  });

  const onChainName = Buffer.from(params.name.trim(), "utf8")
    .subarray(0, 32)
    .toString("utf8")
    .replace(/\uFFFD/g, "");
  const onChainSymbol = Buffer.from(params.symbol.trim(), "utf8")
    .subarray(0, 10)
    .toString("utf8")
    .replace(/\uFFFD/g, "");

  const { instructions } = await client.partner.createConfigAndPool({
    ...curveConfig,
    config: toKitSigner(configKeypair.publicKey),
    feeClaimer: toKitAddress(params.dfsVaultPda),
    leftoverReceiver: toKitAddress(params.creator),
    quoteMint: toKitAddress(params.quoteMint),
    payer: toKitSigner(params.payer),
    preCreatePoolParam: {
      name: onChainName,
      symbol: onChainSymbol,
      uri: params.uri,
      poolCreator: toKitSigner(params.creator),
      baseMint: toKitSigner(baseMintKeypair.publicKey),
    },
  });

  const poolAddr = await deriveDbcPoolAddress(
    toKitAddress(params.quoteMint),
    toKitAddress(baseMintKeypair.publicKey),
    toKitAddress(configKeypair.publicKey)
  );
  const baseVaultAddr = await deriveDbcTokenVaultAddress(
    poolAddr,
    toKitAddress(baseMintKeypair.publicKey)
  );

  return {
    tx: kitInstructionsToWeb3Tx(instructions),
    configKeypair,
    baseMintKeypair,
    poolAddress: new PublicKey(poolAddr),
    baseVaultAddress: new PublicKey(baseVaultAddr),
  };
}

export async function fetchDbcPoolSummary(
  poolAddress: string,
  rpcUrl = DEVNET_RPC_URL
): Promise<DbcPoolSummary | null> {
  const client = getDbcClient(rpcUrl);
  try {
    const pool = await client.state.getPool(toKitAddress(poolAddress));
    if (!pool) return null;
    const state = pool.poolState;
    const config = await client.state.getPoolConfig(state.config);
    if (!config) return null;

    const quoteReserve = BigInt(state.quoteReserve);
    const threshold = BigInt(config.migrationQuoteThreshold);
    const progress =
      threshold > 0n
        ? Math.min(100, Number((quoteReserve * 10000n) / threshold) / 100)
        : 0;
    const isMigrated = Number(state.isMigrated) !== 0;
    const curveComplete = isMigrated || quoteReserve >= threshold;

    return {
      poolAddress,
      configAddress: String(state.config),
      baseMint: String(state.baseMint),
      quoteMint: String(config.quoteMint),
      baseVault: String(state.baseVault),
      quoteVault: String(state.quoteVault),
      baseReserve: BigInt(state.baseReserve),
      quoteReserve,
      migrationQuoteThreshold: threshold,
      progressPercent: progress,
      isMigrated,
      curveComplete,
      partnerQuoteFee: BigInt(state.partnerQuoteFee),
      creatorQuoteFee: BigInt(state.creatorQuoteFee),
      sqrtPrice: BigInt(state.sqrtPrice),
    };
  } catch {
    return null;
  }
}

export async function getDbcSwapQuote(params: {
  poolAddress: string;
  amountIn: bigint;
  swapBaseForQuote: boolean;
  slippageBps?: number;
  rpcUrl?: string;
}): Promise<{
  outputAmount: bigint;
  minimumAmountOut: bigint;
  tradingFee: bigint;
  protocolFee: bigint;
}> {
  const client = getDbcClient(params.rpcUrl);
  const pool = await client.state.getPool(toKitAddress(params.poolAddress));
  if (!pool) throw new Error("DBC pool not found on devnet.");
  const config = await client.state.getPoolConfig(pool.poolState.config);
  if (!config) throw new Error("DBC pool config not found on devnet.");

  const currentPoint = await getCurrentPoint(
    client.rpc,
    config.activationType as ActivationType
  );
  const quote = client.pool.swapQuote({
    virtualPool: pool,
    config,
    swapBaseForQuote: params.swapBaseForQuote,
    amountIn: params.amountIn,
    slippageBps: params.slippageBps ?? 100,
    hasReferral: false,
    currentPoint,
  });

  return {
    outputAmount: BigInt(quote.outputAmount),
    minimumAmountOut: BigInt(quote.minimumAmountOut),
    tradingFee: BigInt(quote.tradingFee),
    protocolFee: BigInt(quote.protocolFee),
  };
}

export async function buildDbcSwapTx(params: {
  owner: PublicKey;
  poolAddress: string;
  amountIn: bigint;
  minimumAmountOut: bigint;
  swapBaseForQuote: boolean;
  rpcUrl?: string;
}): Promise<Transaction> {
  const client = getDbcClient(params.rpcUrl);
  const { instructions } = await client.pool.swap({
    owner: toKitSigner(params.owner),
    pool: toKitAddress(params.poolAddress),
    amountIn: params.amountIn,
    minimumAmountOut: params.minimumAmountOut,
    swapBaseForQuote: params.swapBaseForQuote,
    referralTokenAccount: null,
  });
  return kitInstructionsToWeb3Tx(instructions);
}

/**
 * Triggers manual devnet migration from completed DBC virtual pool to Meteora DAMM v2.
 * Uses web3.js Keypairs for both position NFT mints so Wallet Adapter can co-sign via
 * `sendTransaction(tx, connection, { signers })`, and returns the derived DAMM v2
 * pool, partner position, position NFT account, and base vault addresses.
 */
export async function buildManualMigrateToDammV2Tx(params: {
  payer: PublicKey;
  poolAddress: string;
  dammFeeOptionIndex?: number;
  rpcUrl?: string;
}): Promise<{
  tx: Transaction;
  signers: Keypair[];
  dammV2Pool: string;
  dammV2Position: string;
  dammV2PositionNftAccount: string;
  dammV2BaseVault: string;
}> {
  const client = getDbcClient(params.rpcUrl);
  const dammConfig =
    DAMM_V2_MIGRATION_FEE_ADDRESS[params.dammFeeOptionIndex ?? 2]; // 100 bps default

  const pool = await client.state.getPool(toKitAddress(params.poolAddress));
  if (!pool) throw new Error("DBC virtual pool not found on devnet.");
  const config = await client.state.getPoolConfig(pool.poolState.config);
  if (!config) throw new Error("DBC pool config not found on devnet.");

  const firstPosNftKeypair = Keypair.generate();
  const secondPosNftKeypair = Keypair.generate();

  const {
    getMigrationDammV2Instruction,
    deriveDammV2PoolAddress,
    deriveDbcPoolAuthority,
    getTokenProgram,
    DAMM_V2_PROGRAM_ID: DBC_SDK_DAMM_V2_ID,
  } = await import("@meteora-ag/dynamic-bonding-curve-sdk");
  const {
    DAMM_V2_POOL_AUTHORITY,
    DAMM_V2_PROGRAM_ID,
    DBC_PROGRAM_ID,
  } = await import("@/lib/constants");

  const baseMint = pool.poolState.baseMint;
  const quoteMint = config.quoteMint;

  const dammPool = await deriveDammV2PoolAddress(dammConfig, baseMint, quoteMint);
  const dammPoolPk = new PublicKey(dammPool);
  const baseMintPk = new PublicKey(baseMint);
  const quoteMintPk = new PublicKey(quoteMint);
  const virtualPoolPk = new PublicKey(params.poolAddress);

  const poolAuthority = await deriveDbcPoolAuthority();
  const [migrationMetadata] = PublicKey.findProgramAddressSync(
    [Buffer.from("damm_v2"), virtualPoolPk.toBuffer()],
    DBC_PROGRAM_ID
  );
  const [firstPosition] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), firstPosNftKeypair.publicKey.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [firstPositionNftAccount] = PublicKey.findProgramAddressSync(
    [Buffer.from("position_nft_account"), firstPosNftKeypair.publicKey.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [secondPosition] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), secondPosNftKeypair.publicKey.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [secondPositionNftAccount] = PublicKey.findProgramAddressSync(
    [Buffer.from("position_nft_account"), secondPosNftKeypair.publicKey.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [tokenAVault] = PublicKey.findProgramAddressSync(
    [Buffer.from("token_vault"), baseMintPk.toBuffer(), dammPoolPk.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [tokenBVault] = PublicKey.findProgramAddressSync(
    [Buffer.from("token_vault"), quoteMintPk.toBuffer(), dammPoolPk.toBuffer()],
    DAMM_V2_PROGRAM_ID
  );
  const [dammEventAuthority] = PublicKey.findProgramAddressSync(
    [Buffer.from("__event_authority")],
    DAMM_V2_PROGRAM_ID
  );

  const instruction = getMigrationDammV2Instruction({
    virtualPool: toKitAddress(params.poolAddress),
    migrationMetadata: toKitAddress(migrationMetadata),
    config: pool.poolState.config,
    poolAuthority,
    pool: dammPool,
    firstPositionNftMint: toKitSigner(firstPosNftKeypair.publicKey),
    firstPosition: toKitAddress(firstPosition),
    firstPositionNftAccount: toKitAddress(firstPositionNftAccount),
    secondPositionNftMint: toKitSigner(secondPosNftKeypair.publicKey),
    secondPosition: toKitAddress(secondPosition),
    secondPositionNftAccount: toKitAddress(secondPositionNftAccount),
    dammPoolAuthority: toKitAddress(DAMM_V2_POOL_AUTHORITY),
    ammProgram: DBC_SDK_DAMM_V2_ID,
    baseMint,
    quoteMint,
    tokenAVault: toKitAddress(tokenAVault),
    tokenBVault: toKitAddress(tokenBVault),
    baseVault: pool.poolState.baseVault,
    quoteVault: pool.poolState.quoteVault,
    payer: toKitSigner(params.payer),
    tokenBaseProgram: getTokenProgram(config.tokenType),
    tokenQuoteProgram: getTokenProgram(config.quoteTokenFlag),
    token2022Program: toKitAddress("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"),
    dammEventAuthority: toKitAddress(dammEventAuthority),
    systemProgram: toKitAddress("11111111111111111111111111111111"),
  });

  return {
    tx: kitInstructionsToWeb3Tx([instruction]),
    signers: [firstPosNftKeypair, secondPosNftKeypair],
    dammV2Pool: String(dammPool),
    dammV2Position: firstPosition.toBase58(),
    dammV2PositionNftAccount: firstPositionNftAccount.toBase58(),
    dammV2BaseVault: tokenAVault.toBase58(),
  };
}
