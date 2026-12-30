"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Masthead } from "@/components/Masthead";
import { TrancheLaunchWizard } from "@/components/TrancheLaunchWizard";
import { IssuerOperationsPanel } from "@/components/IssuerOperationsPanel";
import { fetchDfsVaultState, type DfsVaultBreakdown } from "@/lib/meteora/dfs";
import type { TrancheRecord } from "@/lib/storage";

export default function IssuerDeskPage() {
  const { connection } = useConnection();
  const [tranches, setTranches] = useState<TrancheRecord[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [dfsState, setDfsState] = useState<DfsVaultBreakdown | null>(null);

  const activeTranche =
    tranches.find((t) => t.id === selectedId) ?? tranches[0] ?? null;

  const loadTranches = useCallback(async () => {
    const res = await fetch("/api/tranches", { cache: "no-store" });
    const data = (await res.json()) as { tranches?: TrancheRecord[] };
    const list = data.tranches ?? [];
    setTranches(list);
    if (list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }, [selectedId]);

  useEffect(() => {
    loadTranches();
  }, [loadTranches]);

  const refreshDfs = useCallback(async () => {
    if (!activeTranche) {
      setDfsState(null);
      return;
    }
    const state = await fetchDfsVaultState(
      connection,
      new PublicKey(activeTranche.dfsVaultPda)
    );
    setDfsState(state);
  }, [activeTranche, connection]);

  useEffect(() => {
    refreshDfs();
  }, [refreshDfs]);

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
              Cooperative Origination &amp; Treasury Controls
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#1F1713] mt-0.5">
              Issuer &amp; Co-op Desk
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

        <TrancheLaunchWizard
          onLaunched={async (tranche) => {
            await loadTranches();
            setSelectedId(tranche.id);
          }}
        />

        {activeTranche && (
          <IssuerOperationsPanel
            tranche={activeTranche}
            dfsState={dfsState}
            onUpdated={async () => {
              await loadTranches();
              await refreshDfs();
            }}
          />
        )}
      </main>
    </div>
  );
}
