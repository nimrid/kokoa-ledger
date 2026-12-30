"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { CheckCircle2, ExternalLink } from "lucide-react";
import {
  buildClaimUserFee2ToReceiverTx,
  buildFundFeeVaultTx,
  buildFundFromDammV2FeeTx,
  buildFundFromDbcMigrationFeeTx,
  buildFundFromDbcPartnerSurplusTx,
  buildFundFromDbcPartnerTradingFeeTx,
  buildTransferPositionNftToDfsTx,
  type DfsVaultBreakdown,
} from "@/lib/meteora/dfs";
import { buildManualMigrateToDammV2Tx } from "@/lib/meteora/dbc";
import { buildInitializeEpochIx } from "@/lib/anchor/distributor";
import { explorerTxUrl, formatUsdc, USDC_DECIMALS } from "@/lib/constants";
import type { TrancheRecord } from "@/lib/storage";

interface IssuerOperationsPanelProps {
  tranche: TrancheRecord;
  dfsState: DfsVaultBreakdown | null;
  onUpdated: () => Promise<void>;
}

export function IssuerOperationsPanel({
  tranche,
  dfsState,
  onUpdated,
}: IssuerOperationsPanelProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [receiptUsdc, setReceiptUsdc] = useState("100");
  const [shipmentRef, setShipmentRef] = useState("BL-ONDO-2027-01");
  const [dammPoolInput, setDammPoolInput] = useState(tranche.dammV2Pool ?? "");
  const [dammPosInput, setDammPosInput] = useState(tranche.dammV2Position ?? "");
  const [dammNftInput, setDammNftInput] = useState(
    tranche.dammV2PositionNftAccount ?? ""
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
    sig?: string;
  } | null>(null);

  async function recordTx(
    label: string,
    signature: string,
    extraPatch?: Record<string, unknown>
  ) {
    await fetch("/api/tranches", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idOrMint: tranche.baseMint,
        ...extraPatch,
        appendTx: { label, signature, timestamp: new Date().toISOString() },
      }),
    });
    await onUpdated();
  }

  async function runAction(
    key: string,
    label: string,
    fn: () => Promise<{ sig: string; extraPatch?: Record<string, unknown> }>
  ) {
    if (!publicKey) {
      setFeedback({ type: "err", text: "Connect your Solana devnet wallet first." });
      return;
    }
    setBusyAction(key);
    setFeedback(null);
    try {
      const { sig, extraPatch } = await fn();
      await recordTx(label, sig, extraPatch);
      setFeedback({ type: "ok", text: `${label} confirmed on devnet.`, sig });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : `${label} failed.`,
      });
    } finally {
      setBusyAction(null);
    }
  }

  const holderSlot = dfsState?.users.find(
    (u) => u.address === tranche.holderPoolAuthority
  );
  const holderPoolUnclaimed = holderSlot?.feeUnclaimed ?? 0n;

  return (
    <section className="ledger-panel p-5 sm:p-6 space-y-6">
      <div className="pb-4 border-b border-[#DED5C7]">
        <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#23533A] font-semibold">
          Post-Launch Operations · {tranche.symbol}
        </p>
        <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-0.5">
          Settlement, Graduation &amp; Epoch Control
        </h2>
      </div>

      {feedback && (
        <div
          className={`p-3 text-xs flex items-center justify-between border ${
            feedback.type === "ok"
              ? "bg-[#EAF2EC] border-[#23533A]/30 text-[#23533A]"
              : "bg-[#A84423]/5 border-[#A84423]/30 text-[#A84423]"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {feedback.type === "ok" && <CheckCircle2 className="w-3.5 h-3.5" />}
            {feedback.text}
          </span>
          {feedback.sig && (
            <a
              href={explorerTxUrl(feedback.sig)}
              target="_blank"
              rel="noreferrer"
              className="font-mono-tabular underline inline-flex items-center gap-1"
            >
              Explorer <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Deposit Export Receipt (fundFeeVault) */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 space-y-3">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
              01 · Off-Chain Export Settlement
            </p>
            <h3 className="font-display text-base font-medium text-[#1F1713]">
              Deposit Export Receipt ({tranche.quoteSymbol})
            </h3>
            <p className="text-[11px] text-[#6B5A50] mt-0.5">
              Calls Meteora DFS <code className="font-mono-tabular">fundFeeVault</code>{" "}
              to split export buyer proceeds across the immutable 2–5 wallets.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              min="1"
              step="any"
              value={receiptUsdc}
              onChange={(e) => setReceiptUsdc(e.target.value)}
              className="w-full border border-[#C8BBA6] bg-[#FBF9F4] px-3 py-1.5 font-mono-tabular text-xs"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("fund", `Deposit ${receiptUsdc} ${tranche.quoteSymbol} Receipt`, async () => {
                  const atomic = BigInt(
                    Math.floor((Number(receiptUsdc) || 0) * 10 ** USDC_DECIMALS)
                  );
                  const tx = await buildFundFeeVaultTx({
                    connection,
                    feeVault: new PublicKey(tranche.dfsVaultPda),
                    funder: publicKey!,
                    amountAtomic: atomic,
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return { sig };
                })
              }
              className="shrink-0 px-3.5 py-1.5 bg-[#23533A] hover:bg-[#1a3f2c] text-[#FBF9F4] font-mono-tabular text-[11px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
            >
              {busyAction === "fund" ? "Funding…" : "Fund DFS"}
            </button>
          </div>
        </div>

        {/* 2 & 3. Sweep DBC Trading Fees + Release Working Capital (Migration Fee & Surplus) */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 space-y-3">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
              02 · DBC Fee &amp; Working-Capital Sweeps
            </p>
            <h3 className="font-display text-base font-medium text-[#1F1713]">
              Sweep DBC Fees &amp; Migration Capital → DFS
            </h3>
            <p className="text-[11px] text-[#6B5A50] mt-0.5">
              Pull accumulated DBC quote-token trading fees, graduation migration
              fee ({tranche.migrationFeePercent}% working capital), and partner
              surplus into the DFS PDA vault.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("dbc-fee", "Sweep DBC Trading Fees to DFS", async () => {
                  const tx = await buildFundFromDbcPartnerTradingFeeTx({
                    connection,
                    signer: publicKey!,
                    feeVault: new PublicKey(tranche.dfsVaultPda),
                    poolConfig: new PublicKey(tranche.dbcConfig),
                    virtualPool: new PublicKey(tranche.dbcPool),
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return { sig };
                })
              }
              className="px-3 py-1.5 bg-[#1F1713] hover:bg-[#A84423] text-[#FBF9F4] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
            >
              {busyAction === "dbc-fee" ? "Sweeping…" : "Sweep Trading Fees"}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("dbc-mig-fee", "Release Working Capital (DBC Migration Fee)", async () => {
                  const tx = await buildFundFromDbcMigrationFeeTx({
                    connection,
                    signer: publicKey!,
                    feeVault: new PublicKey(tranche.dfsVaultPda),
                    poolConfig: new PublicKey(tranche.dbcConfig),
                    virtualPool: new PublicKey(tranche.dbcPool),
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return { sig };
                })
              }
              className="px-3 py-1.5 bg-[#A84423] hover:bg-[#8E3619] text-[#FBF9F4] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
            >
              {busyAction === "dbc-mig-fee" ? "Releasing…" : "Release Migration Fee"}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("dbc-surplus", "Withdraw DBC Partner Surplus to DFS", async () => {
                  const tx = await buildFundFromDbcPartnerSurplusTx({
                    connection,
                    signer: publicKey!,
                    feeVault: new PublicKey(tranche.dfsVaultPda),
                    poolConfig: new PublicKey(tranche.dbcConfig),
                    virtualPool: new PublicKey(tranche.dbcPool),
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return { sig };
                })
              }
              className="px-3 py-1.5 border border-[#1F1713] text-[#1F1713] hover:bg-[#EFE9DC] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
            >
              {busyAction === "dbc-surplus" ? "Withdrawing…" : "Withdraw Surplus"}
            </button>
          </div>
        </div>

        {/* 4 & 5. Manual Devnet DAMM v2 Graduation & Post-Graduation LP Fee Sweep */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 space-y-3">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
              03 · DAMM v2 Graduation &amp; LP Fees (Devnet Manual)
            </p>
            <h3 className="font-display text-base font-medium text-[#1F1713]">
              Graduate to DAMM v2 &amp; Sweep LP Fees
            </h3>
            <p className="text-[11px] text-[#6B5A50] mt-0.5">
              Trigger manual devnet migration once the curve completes, then
              link the migrated DAMM v2 pool/position to enable live DAMM v2
              swaps and LP fee sweeps.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <input
              value={dammPoolInput}
              onChange={(e) => setDammPoolInput(e.target.value)}
              placeholder="Migrated DAMM v2 Pool Address"
              className="border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 font-mono-tabular text-[11px]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={dammPosInput}
                onChange={(e) => setDammPosInput(e.target.value)}
                placeholder="DAMM v2 Position Address"
                className="border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 font-mono-tabular text-[11px]"
              />
              <input
                value={dammNftInput}
                onChange={(e) => setDammNftInput(e.target.value)}
                placeholder="Position NFT Account"
                className="border border-[#C8BBA6] bg-[#FBF9F4] px-2.5 py-1.5 font-mono-tabular text-[11px]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("migrate", "Manual Migration to Meteora DAMM v2", async () => {
                  const res = await buildManualMigrateToDammV2Tx({
                    payer: publicKey!,
                    poolAddress: tranche.dbcPool,
                  });
                  const sig = await sendTransaction(res.tx, connection, {
                    signers: res.signers,
                  });
                  await connection.confirmTransaction(sig, "confirmed");
                  setDammPoolInput(res.dammV2Pool);
                  setDammPosInput(res.dammV2Position);
                  setDammNftInput(res.dammV2PositionNftAccount);
                  return {
                    sig,
                    extraPatch: {
                      status: "graduated",
                      dammV2Pool: res.dammV2Pool,
                      dammV2Position: res.dammV2Position,
                      dammV2PositionNftAccount: res.dammV2PositionNftAccount,
                      dammV2BaseVault: res.dammV2BaseVault,
                    },
                  };
                })
              }
              className="px-3 py-1.5 bg-[#1F1713] hover:bg-[#A84423] text-[#FBF9F4] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
            >
              {busyAction === "migrate" ? "Migrating…" : "Graduate to DAMM v2"}
            </button>

            <button
              type="button"
              disabled={busyAction !== null || !dammNftInput}
              onClick={() =>
                runAction("nft-owner", "Transfer DAMM v2 Position NFT to DFS PDA", async () => {
                  const tx = buildTransferPositionNftToDfsTx({
                    positionNftAccount: new PublicKey(dammNftInput.trim()),
                    currentOwner: publicKey!,
                    dfsVaultPda: new PublicKey(tranche.dfsVaultPda),
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return { sig };
                })
              }
              className="px-3 py-1.5 border border-[#1F1713] text-[#1F1713] hover:bg-[#EFE9DC] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-40"
            >
              {busyAction === "nft-owner" ? "Transferring…" : "Transfer NFT → DFS"}
            </button>

            <button
              type="button"
              disabled={busyAction !== null || !dammPoolInput || !dammPosInput || !dammNftInput}
              onClick={() =>
                runAction("damm-fee", "Sweep DAMM v2 LP Fees to DFS", async () => {
                  const tx = await buildFundFromDammV2FeeTx({
                    connection,
                    signer: publicKey!,
                    owner: publicKey!,
                    feeVault: new PublicKey(tranche.dfsVaultPda),
                    dammV2Pool: new PublicKey(dammPoolInput.trim()),
                    dammV2Position: new PublicKey(dammPosInput.trim()),
                    dammV2PositionNftAccount: new PublicKey(dammNftInput.trim()),
                  });
                  const sig = await sendTransaction(tx, connection);
                  await connection.confirmTransaction(sig, "confirmed");
                  return {
                    sig,
                    extraPatch: {
                      status: "graduated",
                      dammV2Pool: dammPoolInput.trim(),
                      dammV2Position: dammPosInput.trim(),
                      dammV2PositionNftAccount: dammNftInput.trim(),
                    },
                  };
                })
              }
              className="px-3 py-1.5 border border-[#23533A] text-[#23533A] hover:bg-[#EAF2EC] font-mono-tabular text-[10px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-40"
            >
              {busyAction === "damm-fee" ? "Sweeping…" : "Sweep DAMM v2 LP Fees"}
            </button>
          </div>
        </div>

        {/* 6. Publish Holder Payout Epoch (Preview Snapshot -> Sign claimUserFee2 + initialize_epoch -> Commit) */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 space-y-3">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#9A6B16] font-semibold">
              04 · Trustless Holder Distribution
            </p>
            <h3 className="font-display text-base font-medium text-[#1F1713]">
              Publish Anchor Merkle Receipt Epoch
            </h3>
            <p className="text-[11px] text-[#6B5A50] mt-0.5">
              Snapshots circulating holders on devnet, routes the Holder Pool’s
              unclaimed DFS share (
              <strong className="font-mono-tabular text-[#23533A]">
                {formatUsdc(holderPoolUnclaimed)} {tranche.quoteSymbol}
              </strong>
              ) via <code className="font-mono-tabular">claimUserFee2</code>, and
              initializes the Anchor epoch PDA.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              value={shipmentRef}
              onChange={(e) => setShipmentRef(e.target.value)}
              placeholder="Bill of Lading Ref (e.g. BL-ONDO-2027-01)"
              className="w-full border border-[#C8BBA6] bg-[#FBF9F4] px-3 py-1.5 font-mono-tabular text-xs"
            />
            <button
              type="button"
              disabled={busyAction !== null || holderPoolUnclaimed <= 0n}
              onClick={() =>
                runAction(
                  "publish-epoch",
                  `Publish Holder Payout Epoch (${shipmentRef})`,
                  async () => {
                    if (publicKey!.toBase58() !== tranche.holderPoolAuthority) {
                      throw new Error(
                        `Connect the designated Holder Payout Pool wallet (${tranche.holderPoolAuthority}) to publish an epoch.`
                      );
                    }

                    // 1. Preview snapshot & Merkle root without writing to disk yet
                    const snapRes = await fetch(
                      `/api/epochs/${tranche.baseMint}`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          authority: publicKey!.toBase58(),
                          totalAmountAtomic: holderPoolUnclaimed.toString(),
                          shipmentRef: shipmentRef.trim(),
                          usdcMint: tranche.quoteMint,
                          commit: false,
                        }),
                      }
                    );
                    const snapData = await snapRes.json();
                    if (!snapRes.ok) {
                      throw new Error(snapData.error || "Snapshot failed.");
                    }

                    // 2. Build & confirm atomic initialize_epoch + DFS claimUserFee2 tx
                    const epochPda = new PublicKey(snapData.epochPda);
                    const { instruction: initIx } = buildInitializeEpochIx({
                      authority: publicKey!,
                      trancheMint: new PublicKey(tranche.baseMint),
                      usdcMint: new PublicKey(tranche.quoteMint),
                      epochIndex: BigInt(snapData.epoch.epochIndex),
                      merkleRoot: Uint8Array.from(snapData.rootBytes),
                      totalAmount: holderPoolUnclaimed,
                      snapshotSlot: BigInt(snapData.epoch.snapshotSlot),
                      shipmentRef: shipmentRef.trim(),
                    });

                    const claimToEpochTx = await buildClaimUserFee2ToReceiverTx({
                      connection,
                      feeVault: new PublicKey(tranche.dfsVaultPda),
                      user: publicKey!,
                      payer: publicKey!,
                      receiver: epochPda,
                      feeUnclaimed: holderPoolUnclaimed,
                    });

                    const combinedTx = new Transaction()
                      .add(initIx)
                      .add(...claimToEpochTx.instructions);

                    const sig = await sendTransaction(combinedTx, connection);
                    await connection.confirmTransaction(sig, "confirmed");

                    // 3. Persist epoch manifest only after on-chain confirmation
                    await fetch(`/api/epochs/${tranche.baseMint}`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        commit: true,
                        epochRecord: snapData.epoch,
                        initTxSignature: sig,
                        fundTxSignature: sig,
                      }),
                    });

                    return { sig };
                  }
                )
              }
              className="shrink-0 px-3.5 py-1.5 bg-[#A84423] hover:bg-[#8E3619] disabled:bg-[#C8BBA6] text-[#FBF9F4] font-mono-tabular text-[11px] uppercase tracking-[0.12em] cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === "publish-epoch" ? "Publishing…" : "Publish Epoch"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
