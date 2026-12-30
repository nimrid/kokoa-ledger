"use client";

import React, { useEffect, useRef } from "react";
import { ExternalLink, X, FileCheck2 } from "lucide-react";
import { explorerTxUrl, shortenAddress } from "@/lib/constants";
import type { LedgerTxSignature } from "@/lib/storage";

interface AuditDrawerProps {
  open: boolean;
  onClose: () => void;
  signatures: LedgerTxSignature[];
  trancheSymbol?: string;
}

export function AuditDrawer({
  open,
  onClose,
  signatures,
  trancheSymbol,
}: AuditDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="audit-drawer"
      aria-labelledby="audit-drawer-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="flex items-center justify-between border-b border-[#DED5C7] px-6 py-4 bg-[#EFE9DC]">
        <div>
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
            Solana Devnet Settlement Log
          </p>
          <h1
            id="audit-drawer-title"
            className="font-display text-xl font-medium text-[#1F1713]"
          >
            On-Chain Audit Trail
            {trancheSymbol ? ` · ${trancheSymbol}` : ""}
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close audit trail"
          className="p-1.5 text-[#6B5A50] hover:text-[#1F1713] border border-transparent hover:border-[#DED5C7] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3">
        {signatures.length === 0 ? (
          <div className="border border-dashed border-[#C8BBA6] p-6 text-center">
            <FileCheck2 className="w-6 h-6 text-[#8A786D] mx-auto mb-2" />
            <p className="text-sm text-[#6B5A50]">
              No devnet transactions recorded yet for this tranche.
            </p>
            <p className="text-xs text-[#8A786D] mt-1">
              Every Meteora DBC swap, DFS deposit, DAMM v2 migration, and Anchor
              Merkle claim will appear here with a live Solana Explorer link.
            </p>
          </div>
        ) : (
          signatures.map((item, idx) => (
            <div
              key={`${item.signature}-${idx}`}
              className="border border-[#DED5C7] bg-[#F6F2EA] p-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#1F1713]">
                    {item.label}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#6B5A50] mt-0.5">
                    {new Date(item.timestamp).toLocaleString()}
                  </p>
                </div>
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] px-2 py-0.5 bg-[#EAF2EC] text-[#23533A] border border-[#23533A]/20">
                  Confirmed
                </span>
              </div>
              <a
                href={explorerTxUrl(item.signature)}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 inline-flex items-center gap-1.5 font-mono-tabular text-xs text-[#A84423] hover:text-[#8E3619] underline underline-offset-4"
              >
                {shortenAddress(item.signature, 10)}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-[#DED5C7] px-6 py-3 bg-[#EFE9DC] flex items-center justify-between text-[11px] text-[#6B5A50] font-mono-tabular">
        <span>RPC: api.devnet.solana.com</span>
        <span>Cluster: devnet</span>
      </div>
    </dialog>
  );
}
