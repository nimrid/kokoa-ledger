"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey } from "@solana/web3.js";
import { Plus, Trash2, CheckCircle2, ExternalLink } from "lucide-react";
import {
  CIRCLE_DEVNET_USDC_MINT,
  TEST_USDC_MINT_ADDRESS,
  explorerTxUrl,
} from "@/lib/constants";
import {
  buildCreateFeeVaultPdaTx,
  validateDfsRecipients,
} from "@/lib/meteora/dfs";
import { buildLaunchDbcTrancheTx } from "@/lib/meteora/dbc";
import { confirmSignature } from "@/lib/confirmTx";
import type { TrancheRecord } from "@/lib/storage";

interface TrancheLaunchWizardProps {
  onLaunched: (tranche: TrancheRecord) => Promise<void>;
}

interface RecipientDraft {
  label: string;
  address: string;
  shareBps: number;
  isHolderPool: boolean;
}

export function TrancheLaunchWizard({ onLaunched }: TrancheLaunchWizardProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Lot & Offtake Terms
  const [coopName, setCoopName] = useState("Ondo Origin Cacao Cooperative");
  const [name, setName] = useState("Ondo Origin Cacao Co-op — Main Crop 2027");
  const [symbol, setSymbol] = useState("ONDO-27A");
  const [origin, setOrigin] = useState("Idanre & Ile-Oluji, Ondo State, Nigeria");
  const [volumeMt, setVolumeMt] = useState("45");
  const [grade, setGrade] = useState("Grade-1 Fermented Specialty");
  const [harvestWindow, setHarvestWindow] = useState("Oct 2026 – Feb 2027");
  const [quoteMode, setQuoteMode] = useState<"tusdc" | "circle">(
    TEST_USDC_MINT_ADDRESS ? "tusdc" : "circle"
  );
  const [targetRaiseUsdc, setTargetRaiseUsdc] = useState("500");
  const [migrationFeePct, setMigrationFeePct] = useState("25");

  // Step 2: 2-5 Immutable DFS Splits
  const [recipients, setRecipients] = useState<RecipientDraft[]>([
    {
      label: "Co-op Harvest Operations",
      address: "",
      shareBps: 2500,
      isHolderPool: false,
    },
    {
      label: "Export Aggregator & Logistics",
      address: "",
      shareBps: 1000,
      isHolderPool: false,
    },
    {
      label: "Quality & Grading Escrow",
      address: "",
      shareBps: 500,
      isHolderPool: false,
    },
    {
      label: "Token Holder Receipt Pool",
      address: "",
      shareBps: 6000,
      isHolderPool: true,
    },
  ]);

  const [deploying, setDeploying] = useState(false);
  const [deployStage, setDeployStage] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [deployedSigs, setDeployedSigs] = useState<{
    dfsSig?: string;
    dbcSig?: string;
  }>({});

  const totalBps = recipients.reduce((s, r) => s + (Number(r.shareBps) || 0), 0);

  function fillDemoWallets() {
    const connected = publicKey?.toBase58() ?? Keypair.generate().publicKey.toBase58();
    setRecipients((prev) =>
      prev.map((r, idx) => ({
        ...r,
        address: r.isHolderPool
          ? connected
          : r.address.trim() || Keypair.generate().publicKey.toBase58(),
        // Ensure connected wallet is Holder Pool so issuer can route claims immediately
        ...(idx === prev.length - 1 ? { address: connected } : {}),
      }))
    );
  }

  function updateRecipient(idx: number, patch: Partial<RecipientDraft>) {
    setRecipients((prev) =>
      prev.map((item, i) => {
        if (patch.isHolderPool) {
          return i === idx
            ? { ...item, ...patch, isHolderPool: true }
            : { ...item, isHolderPool: false };
        }
        return i === idx ? { ...item, ...patch } : item;
      })
    );
  }

  function addRecipient() {
    if (recipients.length >= 5) return;
    setRecipients((prev) => [
      ...prev,
      { label: "Additional Stakeholder", address: "", shareBps: 500, isHolderPool: false },
    ]);
  }

  function removeRecipient(idx: number) {
    if (recipients.length <= 2) return;
    setRecipients((prev) => prev.filter((_, i) => i !== idx));
  }

  function validateStep2(): string | null {
    try {
      validateDfsRecipients(
        recipients.map((r) => ({ address: r.address, shareBps: Number(r.shareBps) }))
      );
      if (!recipients.some((r) => r.isHolderPool)) {
        return "Designate one wallet as the Token Holder Receipt Pool.";
      }
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Invalid DFS split configuration.";
    }
  }

  async function handleDeploy() {
    setError(null);
    if (!publicKey) {
      setError("Connect your Solana devnet wallet first.");
      return;
    }
    const splitErr = validateStep2();
    if (splitErr) {
      setError(splitErr);
      return;
    }

    const quoteMintStr =
      quoteMode === "tusdc" && TEST_USDC_MINT_ADDRESS
        ? TEST_USDC_MINT_ADDRESS
        : CIRCLE_DEVNET_USDC_MINT.toBase58();
    const quoteSymbol =
      quoteMode === "tusdc" && TEST_USDC_MINT_ADDRESS ? "tUSDC" : "USDC";
    const quoteMint = new PublicKey(quoteMintStr);

    setDeploying(true);
    setDeployedSigs({});
    try {
      // Tx 1: Create immutable Meteora DFS PDA Fee Vault
      setDeployStage("1/2 Creating Meteora Dynamic Fee Sharing PDA vault…");
      const dfsBaseKeypair = Keypair.generate();
      const { tx: dfsTx, feeVaultPda } = await buildCreateFeeVaultPdaTx({
        connection,
        base: dfsBaseKeypair.publicKey,
        tokenMint: quoteMint,
        owner: publicKey,
        payer: publicKey,
        recipients: recipients.map((r) => ({
          address: r.address.trim(),
          shareBps: Number(r.shareBps),
        })),
      });

      const dfsSig = await sendTransaction(dfsTx, connection, {
        signers: [dfsBaseKeypair],
      });
      await confirmSignature(connection, dfsSig);
      setDeployedSigs((s) => ({ ...s, dfsSig }));

      // Tx 2: Create Meteora DBC Config + Virtual Pool wired to feeClaimer = feeVaultPda
      setDeployStage("2/2 Deploying Meteora Dynamic Bonding Curve pool…");
      const targetRaise = Math.max(10, Number(targetRaiseUsdc) || 500);
      const migFee = Math.max(0, Math.min(50, Number(migrationFeePct) || 25));

      const {
        tx: dbcTx,
        configKeypair,
        baseMintKeypair,
        poolAddress,
        baseVaultAddress,
      } = await buildLaunchDbcTrancheTx({
        payer: publicKey,
        creator: publicKey,
        quoteMint,
        dfsVaultPda: feeVaultPda,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        uri: "https://kokoa-ledger.devnet/metadata/ondo-27a.json",
        totalSupplyTokens: 1_000_000,
        initialMarketCapUsdc: Math.max(50, Math.round(targetRaise * 0.5)),
        migrationMarketCapUsdc: Math.max(150, Math.round(targetRaise * 2)),
        migrationFeePercent: migFee,
      });

      const dbcSig = await sendTransaction(dbcTx, connection, {
        signers: [configKeypair, baseMintKeypair],
      });
      await confirmSignature(connection, dbcSig);
      setDeployedSigs((s) => ({ ...s, dbcSig }));

      const holderPool =
        recipients.find((r) => r.isHolderPool)?.address.trim() ??
        publicKey.toBase58();

      const now = new Date().toISOString();
      const record: TrancheRecord = {
        id: `${symbol.trim().toLowerCase()}-${baseMintKeypair.publicKey
          .toBase58()
          .slice(0, 6)}`,
        symbol: symbol.trim().toUpperCase(),
        name: name.trim(),
        coopName: coopName.trim(),
        origin: origin.trim(),
        volumeMt: Number(volumeMt) || 45,
        grade: grade.trim(),
        harvestWindow: harvestWindow.trim(),
        baseMint: baseMintKeypair.publicKey.toBase58(),
        quoteMint: quoteMintStr,
        quoteSymbol,
        dbcConfig: configKeypair.publicKey.toBase58(),
        dbcPool: poolAddress.toBase58(),
        dbcBaseVault: baseVaultAddress.toBase58(),
        dfsVaultPda: feeVaultPda.toBase58(),
        dfsBasePubkey: dfsBaseKeypair.publicKey.toBase58(),
        holderPoolAuthority: holderPool,
        migrationQuoteThresholdUsdc: targetRaise,
        migrationFeePercent: migFee,
        status: "bonding",
        recipients: recipients.map((r) => ({
          label: r.label.trim() || "Stakeholder",
          address: r.address.trim(),
          shareBps: Number(r.shareBps),
          isHolderPool: r.isHolderPool,
        })),
        txSignatures: [
          { label: "Launch Meteora DBC Pool", signature: dbcSig, timestamp: now },
          { label: "Create Meteora DFS PDA Vault", signature: dfsSig, timestamp: now },
        ],
        createdAt: now,
      };

      const saveRes = await fetch("/api/tranches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      });
      if (!saveRes.ok) {
        const d = await saveRes.json();
        throw new Error(d.error || "Failed to save tranche to local registry.");
      }

      setDeployStage("Deployed and indexed on Solana devnet.");
      await onLaunched(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deployment failed.");
    } finally {
      setDeploying(false);
    }
  }

  return (
    <section className="ledger-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DED5C7]">
        <div>
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#A84423] font-semibold">
            Origination · 3-Step Devnet Deployment
          </p>
          <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-0.5">
            Launch Cocoa Offtake Tranche
          </h2>
        </div>

        <div className="flex items-center gap-1 font-mono-tabular text-[11px]">
          {([1, 2, 3] as const).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setStep(n)}
              className={`px-3 py-1 border cursor-pointer ${
                step === n
                  ? "bg-[#1F1713] text-[#FBF9F4] border-[#1F1713]"
                  : "bg-[#F6F2EA] text-[#6B5A50] border-[#DED5C7]"
              }`}
            >
              0{n}. {n === 1 ? "Lot Terms" : n === 2 ? "DFS Splits" : "Deploy"}
            </button>
          ))}
        </div>
      </div>

      {step === 1 && (
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Cooperative Name
            </span>
            <input
              value={coopName}
              onChange={(e) => setCoopName(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Tranche Title
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Ticker Symbol
            </span>
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular uppercase text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Origin Region
            </span>
            <input
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Contracted Volume (Metric Tons)
            </span>
            <input
              type="number"
              value={volumeMt}
              onChange={(e) => setVolumeMt(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Harvest Window
            </span>
            <input
              value={harvestWindow}
              onChange={(e) => setHarvestWindow(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Quality Grade
            </span>
            <input
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Settlement Quote Token (Devnet)
            </span>
            <select
              value={quoteMode}
              onChange={(e) => setQuoteMode(e.target.value as "tusdc" | "circle")}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular text-[#1F1713]"
            >
              <option value="tusdc" disabled={!TEST_USDC_MINT_ADDRESS}>
                Devnet Test USDC (tUSDC — 1-click faucet)
                {!TEST_USDC_MINT_ADDRESS ? " [Run seed:devnet]" : ""}
              </option>
              <option value="circle">
                Circle Devnet USDC (4zMM…ncDU)
              </option>
            </select>
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Graduation Target Raise (USDC)
            </span>
            <input
              type="number"
              min="10"
              value={targetRaiseUsdc}
              onChange={(e) => setTargetRaiseUsdc(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular text-[#1F1713]"
            />
          </label>
          <label className="block">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#6B5A50]">
              Working-Capital Migration Fee (% → DFS Vault)
            </span>
            <input
              type="number"
              min="0"
              max="50"
              value={migrationFeePct}
              onChange={(e) => setMigrationFeePct(e.target.value)}
              className="mt-1 w-full border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2 font-mono-tabular text-[#1F1713]"
            />
          </label>

          <div className="md:col-span-2 flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-5 py-2.5 bg-[#1F1713] hover:bg-[#A84423] text-[#FBF9F4] font-mono-tabular text-xs uppercase tracking-[0.14em] cursor-pointer"
            >
              Next: Configure DFS Splits →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-[#6B5A50]">
              Configure <strong>2 to 5 unique, immutable wallets</strong> summing
              to exactly <code className="font-mono-tabular">10,000</code> bps.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fillDemoWallets}
                className="px-3 py-1 border border-[#C8BBA6] bg-[#F6F2EA] hover:bg-[#EFE9DC] font-mono-tabular text-[11px] text-[#1F1713] cursor-pointer"
              >
                Autofill Devnet Wallets
              </button>
              <button
                type="button"
                disabled={recipients.length >= 5}
                onClick={addRecipient}
                className="inline-flex items-center gap-1 px-3 py-1 border border-[#C8BBA6] bg-[#F6F2EA] hover:bg-[#EFE9DC] disabled:opacity-40 font-mono-tabular text-[11px] text-[#1F1713] cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Slot
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {recipients.map((rec, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center border border-[#DED5C7] bg-[#F6F2EA] p-3"
              >
                <input
                  value={rec.label}
                  onChange={(e) => updateRecipient(idx, { label: e.target.value })}
                  placeholder="Role label"
                  className="md:col-span-3 border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#1F1713]"
                />
                <input
                  value={rec.address}
                  onChange={(e) => updateRecipient(idx, { address: e.target.value })}
                  placeholder="Solana wallet public key"
                  className="md:col-span-5 border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 font-mono-tabular text-xs text-[#1F1713]"
                />
                <input
                  type="number"
                  min="1"
                  max="9999"
                  value={rec.shareBps}
                  onChange={(e) =>
                    updateRecipient(idx, { shareBps: Number(e.target.value) })
                  }
                  className="md:col-span-2 border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 font-mono-tabular text-xs text-right text-[#1F1713]"
                />
                <div className="md:col-span-2 flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-[#6B5A50] cursor-pointer">
                    <input
                      type="radio"
                      name="holderPool"
                      checked={rec.isHolderPool}
                      onChange={() => updateRecipient(idx, { isHolderPool: true })}
                    />
                    Holder Pool
                  </label>
                  <button
                    type="button"
                    disabled={recipients.length <= 2}
                    onClick={() => removeRecipient(idx)}
                    aria-label="Remove recipient"
                    className="p-1 text-[#8A786D] hover:text-[#A84423] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DED5C7]">
            <p
              className={`font-mono-tabular text-xs font-semibold ${
                totalBps === 10_000 ? "text-[#23533A]" : "text-[#A84423]"
              }`}
            >
              Total Allocation: {totalBps.toLocaleString()} / 10,000 bps (
              {(totalBps / 100).toFixed(2)}%)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 border border-[#C8BBA6] text-xs font-mono-tabular text-[#6B5A50] cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => {
                  const err = validateStep2();
                  if (err) setError(err);
                  else {
                    setError(null);
                    setStep(3);
                  }
                }}
                className="px-5 py-2 bg-[#1F1713] hover:bg-[#A84423] text-[#FBF9F4] font-mono-tabular text-xs uppercase tracking-[0.14em] cursor-pointer"
              >
                Review &amp; Deploy →
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="mt-5 space-y-4">
          <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 space-y-2 text-xs">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#6B5A50]">
              On-Chain Deployment Summary (2 Wallet Signatures)
            </p>
            <p>
              <strong>Tranche:</strong> {name} ({symbol}) · {volumeMt} MT · {origin}
            </p>
            <p>
              <strong>DBC Curve:</strong> Target {targetRaiseUsdc}{" "}
              {quoteMode === "tusdc" && TEST_USDC_MINT_ADDRESS ? "tUSDC" : "USDC"}{" "}
              · Working-Capital Migration Fee {migrationFeePct}% · CollectFeeMode:
              QuoteToken → DAMM v2 (OnlyB)
            </p>
            <p>
              <strong>DFS PDA Vault:</strong> {recipients.length} immutable
              wallets wired as <code className="font-mono-tabular">PoolConfig.feeClaimer</code>.
            </p>
          </div>

          {deployStage && (
            <p className="font-mono-tabular text-xs text-[#23533A]">
              {deployStage}
            </p>
          )}

          {(deployedSigs.dfsSig || deployedSigs.dbcSig) && (
            <div className="border border-[#23533A]/30 bg-[#EAF2EC] p-3.5 space-y-1.5 text-xs text-[#23533A]">
              {deployedSigs.dfsSig && (
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    DFS PDA Vault Created
                  </span>
                  <a
                    href={explorerTxUrl(deployedSigs.dfsSig)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-tabular underline inline-flex items-center gap-1"
                  >
                    Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
              {deployedSigs.dbcSig && (
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Meteora DBC Pool Launched
                  </span>
                  <a
                    href={explorerTxUrl(deployedSigs.dbcSig)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-tabular underline inline-flex items-center gap-1"
                  >
                    Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={deploying}
              className="px-4 py-2 border border-[#C8BBA6] text-xs font-mono-tabular text-[#6B5A50] cursor-pointer"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={!publicKey || deploying}
              onClick={handleDeploy}
              className="px-6 py-2.5 bg-[#A84423] hover:bg-[#8E3619] disabled:bg-[#C8BBA6] text-[#FBF9F4] font-mono-tabular text-xs uppercase tracking-[0.16em] font-semibold cursor-pointer disabled:cursor-not-allowed"
            >
              {!publicKey
                ? "Connect Wallet to Deploy"
                : deploying
                  ? "Deploying on Devnet…"
                  : "Deploy DFS Vault + DBC Pool"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-4 text-xs text-[#A84423] border border-[#A84423]/30 bg-[#A84423]/5 p-3">
          {error}
        </p>
      )}
    </section>
  );
}
