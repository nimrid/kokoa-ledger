import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import type { MerkleManifest, MerkleLeafEntry } from "./merkle";

export interface DfsRecipientMeta {
  label: string;
  address: string;
  shareBps: number;
  isHolderPool?: boolean;
}

export interface LedgerTxSignature {
  label: string;
  signature: string;
  timestamp: string;
}

export interface TrancheRecord {
  id: string;
  symbol: string;
  name: string;
  coopName: string;
  origin: string;
  volumeMt: number;
  grade: string;
  harvestWindow: string;
  baseMint: string;
  quoteMint: string;
  quoteSymbol: string;
  dbcConfig: string;
  dbcPool: string;
  dbcBaseVault: string;
  dfsVaultPda: string;
  dfsBasePubkey: string;
  holderPoolAuthority: string;
  migrationQuoteThresholdUsdc: number;
  migrationFeePercent: number;
  status: "bonding" | "graduated";
  dammV2Pool?: string;
  dammV2Position?: string;
  dammV2PositionNftAccount?: string;
  dammV2BaseVault?: string;
  recipients: DfsRecipientMeta[];
  txSignatures: LedgerTxSignature[];
  createdAt: string;
}

export interface EpochRecord {
  trancheMint: string;
  epochIndex: number;
  authority: string;
  epochPda: string;
  vaultAta: string;
  shipmentRef: string;
  snapshotSlot: number;
  totalAmount: string;
  rootHex: string;
  initTxSignature?: string;
  fundTxSignature?: string;
  createdAt: string;
  manifest: MerkleManifest;
}

const TRANCHES_KEY = "kokoa:tranches";
const epochsKey = (trancheMint: string) => `kokoa:epochs:${trancheMint}`;

const DATA_DIR = path.join(process.cwd(), "data");
const TRANCHES_FILE = path.join(DATA_DIR, "tranches.json");
const EPOCHS_DIR = path.join(DATA_DIR, "epochs");

let cachedRedis: Redis | null | undefined;

export function getUpstashRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (url && token) {
    cachedRedis = new Redis({ url, token });
    return cachedRedis;
  }
  cachedRedis = null;
  return null;
}

export function isUpstashConfigured(): boolean {
  return Boolean(
    (process.env.UPSTASH_REDIS_REST_URL &&
      process.env.UPSTASH_REDIS_REST_TOKEN) ||
      (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
  );
}

function ensureLocalDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(EPOCHS_DIR)) fs.mkdirSync(EPOCHS_DIR, { recursive: true });
}

function epochFilePath(trancheMint: string, epochIndex: number): string {
  return path.join(EPOCHS_DIR, `${trancheMint}-${epochIndex}.json`);
}

export async function listTranches(): Promise<TrancheRecord[]> {
  const redis = getUpstashRedis();
  if (redis) {
    const raw = await redis.get<TrancheRecord[]>(TRANCHES_KEY);
    return Array.isArray(raw) ? raw : [];
  }

  ensureLocalDirs();
  if (!fs.existsSync(TRANCHES_FILE)) return [];
  const raw = fs.readFileSync(TRANCHES_FILE, "utf8");
  return JSON.parse(raw) as TrancheRecord[];
}

export async function getTranche(
  idOrMint: string
): Promise<TrancheRecord | undefined> {
  const tranches = await listTranches();
  return tranches.find(
    (t) => t.id === idOrMint || t.baseMint === idOrMint || t.dbcPool === idOrMint
  );
}

export async function saveTranche(record: TrancheRecord): Promise<void> {
  const existing = (await listTranches()).filter(
    (t) => t.id !== record.id && t.baseMint !== record.baseMint
  );
  existing.unshift(record);

  const redis = getUpstashRedis();
  if (redis) {
    await redis.set(TRANCHES_KEY, existing);
    return;
  }

  ensureLocalDirs();
  fs.writeFileSync(TRANCHES_FILE, JSON.stringify(existing, null, 2), "utf8");
}

export async function updateTranche(
  idOrMint: string,
  patch: Partial<TrancheRecord> & { appendTx?: LedgerTxSignature }
): Promise<TrancheRecord> {
  const tranches = await listTranches();
  const idx = tranches.findIndex(
    (t) => t.id === idOrMint || t.baseMint === idOrMint || t.dbcPool === idOrMint
  );
  if (idx === -1) {
    throw new Error(`Tranche not found: ${idOrMint}`);
  }
  const current = tranches[idx];
  const { appendTx, ...rest } = patch;
  const updated: TrancheRecord = {
    ...current,
    ...rest,
    txSignatures: appendTx
      ? [appendTx, ...current.txSignatures]
      : rest.txSignatures ?? current.txSignatures,
  };
  tranches[idx] = updated;

  const redis = getUpstashRedis();
  if (redis) {
    await redis.set(TRANCHES_KEY, tranches);
    return updated;
  }

  ensureLocalDirs();
  fs.writeFileSync(TRANCHES_FILE, JSON.stringify(tranches, null, 2), "utf8");
  return updated;
}

export async function saveEpoch(record: EpochRecord): Promise<void> {
  const redis = getUpstashRedis();
  if (redis) {
    await redis.hset(epochsKey(record.trancheMint), {
      [String(record.epochIndex)]: record,
    });
    return;
  }

  ensureLocalDirs();
  fs.writeFileSync(
    epochFilePath(record.trancheMint, record.epochIndex),
    JSON.stringify(record, null, 2),
    "utf8"
  );
}

export async function listEpochs(trancheMint: string): Promise<EpochRecord[]> {
  const redis = getUpstashRedis();
  if (redis) {
    const map = await redis.hgetall<Record<string, EpochRecord>>(
      epochsKey(trancheMint)
    );
    if (!map) return [];
    return Object.values(map).sort((a, b) => b.epochIndex - a.epochIndex);
  }

  ensureLocalDirs();
  const prefix = `${trancheMint}-`;
  const files = fs
    .readdirSync(EPOCHS_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json"));
  return files
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(EPOCHS_DIR, f), "utf8")
        ) as EpochRecord
    )
    .sort((a, b) => b.epochIndex - a.epochIndex);
}

export async function getEpoch(
  trancheMint: string,
  epochIndex: number
): Promise<EpochRecord | undefined> {
  const redis = getUpstashRedis();
  if (redis) {
    const record = await redis.hget<EpochRecord>(
      epochsKey(trancheMint),
      String(epochIndex)
    );
    return record ?? undefined;
  }

  ensureLocalDirs();
  const file = epochFilePath(trancheMint, epochIndex);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as EpochRecord;
}

export async function getEpochProof(
  trancheMint: string,
  epochIndex: number,
  wallet: string
): Promise<{ epoch: EpochRecord; leaf: MerkleLeafEntry } | undefined> {
  const epoch = await getEpoch(trancheMint, epochIndex);
  if (!epoch) return undefined;
  const leaf = epoch.manifest.leaves.find((l) => l.wallet === wallet);
  if (!leaf) return undefined;
  return { epoch, leaf };
}
