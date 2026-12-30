"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Masthead } from "@/components/Masthead";
import { DfsSplitLedger } from "@/components/DfsSplitLedger";
import { EpochClaimsTable } from "@/components/EpochClaimsTable";
import { fetchDfsVaultState, type DfsVaultBreakdown } from "@/lib/meteora/dfs";
import type { EpochRecord, TrancheRecord } from "@/lib/storage";

export default function ClaimsPage() {
  const { connection } = useConnection();
  const [tranches, setTranches] = useState<TrancheRecord[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [dfsState, setDfsState] = useState<DfsVaultBreakdown | null>(null);
  const [epochs, setEpochs] = useState<EpochRecord[]>([]);

  const activeTranche =
    tranches.find((t) => t.id === selectedId) ?? tranches[0] ?? null;

  const loadData = useCallback(async () => {
    const res = await fetch("/api/tranches", { cache: "no-store" });
    const data = (await res.json()) as { tranches?: TrancheRecord[] };
    const list = data.tranches ?? [];
    setTranches(list);
    if (list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const refreshChain = useCallback(async () => {
    if (!activeTranche) return;
    const [dfs, epRes] = await Promise.all([
      fetchDfsVaultState(connection, new PublicKey(activeTranche.dfsVaultPda)),
      fetch(`/api/epochs/${activeTranche.baseMint}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ epochs: [] })),
    ]);
    setDfsState(dfs);
    setEpochs(epRes.epochs ?? []);
  }, [activeTranche, connection]);

  useEffect(() => {
    refreshChain();
  }, [refreshChain]);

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
    await loadData();
    await refreshChain();
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Masthead
        signatures={activeTranche?.txSignatures ?? []}
        trancheSymbol={activeTranche?.symbol}
      />

      <main className="flex-1 max-w-[1340px] w-full mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
              Settlement &amp; Distribution Ledger
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#1F1713] mt-0.5">
              Vault &amp; Holder Claims
            </h1>
          </div>

          {tranches.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {tranches.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`px-3 py-1.5 text-xs font-mono-tabular border cursor-pointer ${
                    activeTranche?.id === t.id
                      ? "bg-[#1F1713] text-[#FBF9F4] border-[#1F1713]"
                      : "bg-[#FBF9F4] text-[#6B5A50] border-[#DED5C7]"
                  }`}
                >
                  {t.symbol}
                </button>
              ))}
            </div>
          )}
        </div>

        {!activeTranche ? (
          <section className="ledger-panel p-10 text-center space-y-3">
            <h2 className="font-display text-2xl text-[#1F1713]">
              No Devnet Tranche Deployed Yet
            </h2>
            <p className="text-sm text-[#6B5A50] max-w-lg mx-auto">
              Deploy a cocoa co-op offtake tranche from the Issuer Desk to
              create its immutable Meteora Dynamic Fee Sharing vault and begin
              settling export receipts.
            </p>
            <Link
              href="/issuer"
              className="inline-block mt-2 px-5 py-2.5 bg-[#A84423] hover:bg-[#8E3619] text-[#FBF9F4] text-xs font-mono-tabular uppercase tracking-[0.14em]"
            >
              Go to Issuer Desk →
            </Link>
          </section>
        ) : (
          <div className="space-y-6">
            <DfsSplitLedger
              tranche={activeTranche}
              dfsState={dfsState}
              onTxConfirmed={handleTxConfirmed}
            />
            <EpochClaimsTable
              tranche={activeTranche}
              epochs={epochs}
              onTxConfirmed={handleTxConfirmed}
            />
          </div>
        )}
      </main>
    </div>
  );
}
