import fs from "node:fs";
import path from "node:path";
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

const DATA_DIR = path.join(process.cwd(), "data");
const TRANCHES_FILE = path.join(DATA_DIR, "tranches.json");
const EPOCHS_DIR = path.join(DATA_DIR, "epochs");

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(EPOCHS_DIR)) fs.mkdirSync(EPOCHS_DIR, { recursive: true });
}

export function listTranches(): TrancheRecord[] {
  ensureDirs();
  if (!fs.existsSync(TRANCHES_FILE)) return [];
  const raw = fs.readFileSync(TRANCHES_FILE, "utf8");
  return JSON.parse(raw) as TrancheRecord[];
}

export function getTranche(idOrMint: string): TrancheRecord | undefined {
  return listTranches().find(
    (t) => t.id === idOrMint || t.baseMint === idOrMint || t.dbcPool === idOrMint
  );
}

export function saveTranche(record: TrancheRecord): void {
  ensureDirs();
  const existing = listTranches().filter((t) => t.id !== record.id && t.baseMint !== record.baseMint);
  existing.unshift(record);
  fs.writeFileSync(TRANCHES_FILE, JSON.stringify(existing, null, 2), "utf8");
}

export function updateTranche(
  idOrMint: string,
  patch: Partial<TrancheRecord> & { appendTx?: LedgerTxSignature }
): TrancheRecord {
  ensureDirs();
  const tranches = listTranches();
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
  fs.writeFileSync(TRANCHES_FILE, JSON.stringify(tranches, null, 2), "utf8");
  return updated;
}

function epochFilePath(trancheMint: string, epochIndex: number): string {
  return path.join(EPOCHS_DIR, `${trancheMint}-${epochIndex}.json`);
}

export function saveEpoch(record: EpochRecord): void {
  ensureDirs();
  fs.writeFileSync(
    epochFilePath(record.trancheMint, record.epochIndex),
    JSON.stringify(record, null, 2),
    "utf8"
  );
}

export function listEpochs(trancheMint: string): EpochRecord[] {
  ensureDirs();
  const prefix = `${trancheMint}-`;
  const files = fs
    .readdirSync(EPOCHS_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json"));
  return files
    .map((f) => JSON.parse(fs.readFileSync(path.join(EPOCHS_DIR, f), "utf8")) as EpochRecord)
    .sort((a, b) => b.epochIndex - a.epochIndex);
}

export function getEpoch(
  trancheMint: string,
  epochIndex: number
): EpochRecord | undefined {
  ensureDirs();
  const file = epochFilePath(trancheMint, epochIndex);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as EpochRecord;
}

export function getEpochProof(
  trancheMint: string,
  epochIndex: number,
  wallet: string
): { epoch: EpochRecord; leaf: MerkleLeafEntry } | undefined {
  const epoch = getEpoch(trancheMint, epochIndex);
  if (!epoch) return undefined;
  const leaf = epoch.manifest.leaves.find((l) => l.wallet === wallet);
  if (!leaf) return undefined;
  return { epoch, leaf };
}
