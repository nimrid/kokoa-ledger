"use client";

import React from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import {
  explorerAddressUrl,
  formatUsdc,
  shortenAddress,
} from "@/lib/constants";

interface CashFlowPipelineProps {
  dbcPool?: string;
  dammV2Pool?: string;
  dfsVaultPda?: string;
  dfsTotalFundedAtomic: bigint;
  epochCount: number;
  epochTotalDistributedAtomic: bigint;
  quoteSymbol: string;
  recipientCount: number;
}

export function CashFlowPipeline({
  dbcPool,
  dammV2Pool,
  dfsVaultPda,
  dfsTotalFundedAtomic,
  epochCount,
  epochTotalDistributedAtomic,
  quoteSymbol,
  recipientCount,
}: CashFlowPipelineProps) {
  return (
    <section className="ledger-panel p-5 sm:p-6">
      <div className="pb-4 border-b border-[#DED5C7]">
        <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
          Two-Stage Settlement Architecture
        </p>
        <h2 className="font-display text-xl font-medium text-[#1F1713] mt-0.5">
          On-Chain Cash-Flow Pipeline
        </h2>
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {/* Stage 1: Meteora DBC -> DAMM v2 */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#A84423] font-semibold">
                Stage 01 · Market
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#8A786D] hidden md:block" />
            </div>
            <h3 className="font-display text-base font-medium text-[#1F1713] mt-1">
              Meteora DBC → DAMM v2
            </h3>
            <p className="text-xs text-[#6B5A50] mt-1.5 leading-relaxed">
              Quote-token trading fees (80% after 20% protocol cut), graduation
              working-capital fee, and post-migration DAMM v2 LP fees route into
              DFS.
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-[#DED5C7] space-y-1 font-mono-tabular text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">DBC Pool</span>
              {dbcPool ? (
                <a
                  href={explorerAddressUrl(dbcPool)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#1F1713] hover:text-[#A84423]"
                >
                  {shortenAddress(dbcPool)}
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ) : (
                <span className="text-[#8A786D]">Not deployed</span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">DAMM v2</span>
              {dammV2Pool ? (
                <a
                  href={explorerAddressUrl(dammV2Pool)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#23533A] hover:underline"
                >
                  {shortenAddress(dammV2Pool)}
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ) : (
                <span className="text-[#8A786D]">Pending graduation</span>
              )}
            </div>
          </div>
        </div>

        {/* Stage 2: Meteora DFS PDA */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#23533A] font-semibold">
                Stage 02 · Immutable Split
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#8A786D] hidden md:block" />
            </div>
            <h3 className="font-display text-base font-medium text-[#1F1713] mt-1">
              Meteora DFS PDA Vault
            </h3>
            <p className="text-xs text-[#6B5A50] mt-1.5 leading-relaxed">
              Accepts DBC/DAMM v2 sweeps and off-chain cocoa export receipts (
              <code className="text-[10px]">fundFeeVault</code>), splitting
              immutably across {recipientCount} fixed wallets.
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-[#DED5C7] space-y-1 font-mono-tabular text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">Total Funded</span>
              <span className="font-semibold text-[#23533A]">
                {formatUsdc(dfsTotalFundedAtomic)} {quoteSymbol}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">Vault PDA</span>
              {dfsVaultPda ? (
                <a
                  href={explorerAddressUrl(dfsVaultPda)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#1F1713] hover:text-[#A84423]"
                >
                  {shortenAddress(dfsVaultPda)}
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ) : (
                <span className="text-[#8A786D]">Not deployed</span>
              )}
            </div>
          </div>
        </div>

        {/* Stage 3: Anchor Merkle Receipt Distributor */}
        <div className="border border-[#DED5C7] bg-[#F6F2EA] p-4 flex flex-col justify-between">
          <div>
            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#9A6B16] font-semibold">
              Stage 03 · Trustless Claims
            </span>
            <h3 className="font-display text-base font-medium text-[#1F1713] mt-1">
              Anchor Merkle Epochs
            </h3>
            <p className="text-xs text-[#6B5A50] mt-1.5 leading-relaxed">
              The Holder Payout Pool routes its DFS share via{" "}
              <code className="text-[10px]">claimUserFee2</code> into
              authority-scoped epoch PDA vaults for any token holder to claim
              pro-rata.
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-[#DED5C7] space-y-1 font-mono-tabular text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">Published Epochs</span>
              <span className="font-semibold text-[#1F1713]">{epochCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8A786D]">Holder Pool Settled</span>
              <span className="font-semibold text-[#1F1713]">
                {formatUsdc(epochTotalDistributedAtomic)} {quoteSymbol}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
