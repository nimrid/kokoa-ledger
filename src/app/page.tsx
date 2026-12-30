"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { MapPin, Scale, Calendar, Award, ArrowUpRight } from "lucide-react";
import { Masthead } from "@/components/Masthead";
import { BondingCurveChart } from "@/components/BondingCurveChart";
import { CashFlowPipeline } from "@/components/CashFlowPipeline";
import { SwapTicket } from "@/components/SwapTicket";
import { fetchDbcPoolSummary, type DbcPoolSummary } from "@/lib/meteora/dbc";
import { fetchDfsVaultState, type DfsVaultBreakdown } from "@/lib/meteora/dfs";
import type { EpochRecord, TrancheRecord } from "@/lib/storage";

export default function TradeDeskPage() {
  const { connection } = useConnection();
  const [tranches, setTranches] = useState<TrancheRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [dbcState, setDbcState] = useState<DbcPoolSummary | null>(null);
  const [dfsState, setDfsState] = useState<DfsVaultBreakdown | null>(null);
  const [epochs, setEpochs] = useState<EpochRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const activeTranche =
    tranches.find((t) => t.id === selectedId) ?? tranches[0] ?? null;

  const loadRegistry = useCallback(async () => {
    try {
      const res = await fetch("/api/tranches", { cache: "no-store" });
      const data = (await res.json()) as { tranches?: TrancheRecord[] };
      const list = data.tranches ?? [];
      setTranches(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadRegistry();
  }, [loadRegistry]);

  const refreshOnChain = useCallback(async () => {
    if (!activeTranche) {
      setDbcState(null);
      setDfsState(null);
      setEpochs([]);
      return;
    }

    const [dbc, dfs, epochRes] = await Promise.all([
      fetchDbcPoolSummary(activeTranche.dbcPool),
      fetchDfsVaultState(connection, new PublicKey(activeTranche.dfsVaultPda)),
      fetch(`/api/epochs/${activeTranche.baseMint}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ epochs: [] })),
    ]);

    setDbcState(dbc);
    setDfsState(dfs);
    setEpochs(epochRes.epochs ?? []);
  }, [activeTranche, connection]);

  useEffect(() => {
    refreshOnChain();
  }, [refreshOnChain]);

  async function handleTxConfirmed(label: string, signature: string) {
    if (!activeTranche) return;
    await fetch("/api/tranches", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idOrMint: activeTranche.baseMint,
        appendTx: { label, signature, timestamp: new Date().toISOString() },
      }),
    });
    await loadRegistry();
    await refreshOnChain();
  }

  const epochTotalDistributed = epochs.reduce(
    (sum, e) => sum + BigInt(e.totalAmount),
    0n
  );

  // Flagship pilot defaults when no devnet tranche has been deployed yet
  const displayName =
    activeTranche?.name ?? "Ondo Origin Cacao Co-op — Main Crop 2027 Tranche";
  const displaySymbol = activeTranche?.symbol ?? "ONDO-27A";
  const displayOrigin =
    activeTranche?.origin ?? "Idanre & Ile-Oluji, Ondo State, Nigeria";
  const displayVolume = activeTranche?.volumeMt ?? 45;
  const displayGrade = activeTranche?.grade ?? "Grade-1 Fermented Specialty";
  const displayHarvest = activeTranche?.harvestWindow ?? "Oct 2026 – Feb 2027";
  const displayQuoteSymbol = activeTranche?.quoteSymbol ?? "tUSDC";
  const displayThresholdAtomic =
    dbcState?.migrationQuoteThreshold ??
    BigInt((activeTranche?.migrationQuoteThresholdUsdc ?? 500) * 1_000_000);
  const displayMigFeePct = activeTranche?.migrationFeePercent ?? 25;

  return (
    <div className="min-h-screen flex flex-col">
      <Masthead
        signatures={activeTranche?.txSignatures ?? []}
        trancheSymbol={displaySymbol}
      />

      <main className="flex-1 max-w-[1340px] w-full mx-auto px-5 sm:px-8 py-8 space-y-6">
        {/* Tranche switcher strip when multiple devnet tranches exist */}
        {tranches.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#6B5A50] mr-1">
              Active Tranches:
            </span>
            {tranches.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`px-3 py-1 text-xs font-mono-tabular border cursor-pointer transition-colors ${
                  activeTranche?.id === t.id
                    ? "bg-[#1F1713] text-[#FBF9F4] border-[#1F1713]"
                    : "bg-[#FBF9F4] text-[#6B5A50] border-[#DED5C7] hover:border-[#1F1713]"
                }`}
              >
                {t.symbol} · {t.volumeMt} MT
              </button>
            ))}
          </div>
        )}

        {/* Editorial Lot Masthead / Bill-of-Lading Header */}
        <section className="ledger-panel p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2.5 mb-2">
                <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.16em] px-2 py-0.5 bg-[#1F1713] text-[#FBF9F4]">
                  {displaySymbol}
                </span>
                {activeTranche ? (
                  <span
                    className={`font-mono-tabular text-[10px] uppercase tracking-[0.14em] px-2.5 py-0.5 border ${
                      activeTranche.status === "graduated" || dbcState?.isMigrated
                        ? "bg-[#EAF2EC] text-[#23533A] border-[#23533A]/30"
                        : "bg-[#FAF1DF] text-[#9A6B16] border-[#9A6B16]/30"
                    }`}
                  >
                    {activeTranche.status === "graduated" || dbcState?.isMigrated
                      ? "Graduated to Meteora DAMM v2"
                      : "Bonding Curve Active on Devnet"}
                  </span>
                ) : (
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] px-2.5 py-0.5 border border-[#C8BBA6] bg-[#EFE9DC] text-[#6B5A50]">
                    {loading ? "Syncing Devnet…" : "Pilot Blueprint · Ready to Deploy"}
                  </span>
                )}
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1F1713] leading-tight">
                {displayName}
              </h1>
              <p className="text-sm text-[#6B5A50] mt-2 leading-relaxed">
                Fractionalized pre-harvest cocoa offtake tranche settled in{" "}
                {displayQuoteSymbol}. Buyers provide upfront liquidity on
                Meteora DBC; trading fees, graduation working-capital release,
                and export bill-of-lading receipts flow through an immutable
                Meteora DFS vault into trustless Anchor Merkle holder claims.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/claims"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#C8BBA6] bg-[#F6F2EA] hover:bg-[#EFE9DC] text-xs font-mono-tabular text-[#1F1713]"
              >
                Vault &amp; Claims
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/issuer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1F1713] hover:bg-[#A84423] text-xs font-mono-tabular text-[#FBF9F4] transition-colors"
              >
                Issuer Desk
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Commodity Metadata Strip */}
          <dl className="mt-6 pt-5 border-t border-[#DED5C7] grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <dt className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#8A786D]">
                <MapPin className="w-3 h-3 text-[#A84423]" />
                Origin Cooperative
              </dt>
              <dd className="text-sm font-medium text-[#1F1713] mt-1">
                {displayOrigin}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#8A786D]">
                <Scale className="w-3 h-3 text-[#A84423]" />
                Contracted Lot Volume
              </dt>
              <dd className="font-mono-tabular text-sm font-medium text-[#1F1713] mt-1">
                {displayVolume} Metric Tons
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#8A786D]">
                <Award className="w-3 h-3 text-[#A84423]" />
                Quality Grade
              </dt>
              <dd className="text-sm font-medium text-[#1F1713] mt-1">
                {displayGrade}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#8A786D]">
                <Calendar className="w-3 h-3 text-[#A84423]" />
                Harvest &amp; Settlement Window
              </dt>
              <dd className="font-mono-tabular text-sm font-medium text-[#1F1713] mt-1">
                {displayHarvest}
              </dd>
            </div>
          </dl>
        </section>

        {/* Primary Two-Column Desk Layout (65% Curve & Pipeline | 35% Trade Ticket) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <BondingCurveChart
              quoteReserveAtomic={dbcState?.quoteReserve ?? 0n}
              migrationThresholdAtomic={displayThresholdAtomic}
              migrationFeePercent={displayMigFeePct}
              progressPercent={dbcState?.progressPercent ?? 0}
              quoteSymbol={displayQuoteSymbol}
              status={
                activeTranche
                  ? activeTranche.status === "graduated" || dbcState?.isMigrated
                    ? "graduated"
                    : "bonding"
                  : "preview"
              }
            />

            <CashFlowPipeline
              dbcPool={activeTranche?.dbcPool}
              dammV2Pool={activeTranche?.dammV2Pool}
              dfsVaultPda={activeTranche?.dfsVaultPda}
              dfsTotalFundedAtomic={dfsState?.totalFundedFee ?? 0n}
              epochCount={epochs.length}
              epochTotalDistributedAtomic={epochTotalDistributed}
              quoteSymbol={displayQuoteSymbol}
              recipientCount={activeTranche?.recipients.length ?? 4}
            />
          </div>

          <div className="lg:col-span-4">
            <SwapTicket
              tranche={activeTranche}
              dbcState={dbcState}
              onTxConfirmed={handleTxConfirmed}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
