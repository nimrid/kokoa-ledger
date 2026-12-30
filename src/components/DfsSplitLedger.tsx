"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { ExternalLink, ShieldCheck, CheckCircle2 } from "lucide-react";
import {
  buildClaimUserFeeTx,
  type DfsVaultBreakdown,
} from "@/lib/meteora/dfs";
import {
  explorerAddressUrl,
  explorerTxUrl,
  formatUsdc,
  shortenAddress,
} from "@/lib/constants";
import { confirmSignature } from "@/lib/confirmTx";
import type { TrancheRecord } from "@/lib/storage";

interface DfsSplitLedgerProps {
  tranche: TrancheRecord;
  dfsState: DfsVaultBreakdown | null;
  onTxConfirmed: (label: string, signature: string) => Promise<void>;
}

export function DfsSplitLedger({
  tranche,
  dfsState,
  onTxConfirmed,
}: DfsSplitLedgerProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [claimingAddr, setClaimingAddr] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
    sig?: string;
  } | null>(null);

  const connectedAddr = publicKey?.toBase58();

  async function handleClaim(address: string, feeUnclaimed: bigint, label: string) {
    if (!publicKey) return;
    setClaimingAddr(address);
    setStatusMsg(null);
    try {
      const tx = await buildClaimUserFeeTx({
        connection,
        feeVault: new PublicKey(tranche.dfsVaultPda),
        user: publicKey,
        payer: publicKey,
        feeUnclaimed,
      });
      const sig = await sendTransaction(tx, connection);
      await confirmSignature(connection, sig);
      await onTxConfirmed(`DFS Claim (${label})`, sig);
      setStatusMsg({
        type: "ok",
        text: `Claimed ${formatUsdc(feeUnclaimed)} ${tranche.quoteSymbol} for ${label}`,
        sig,
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "DFS claim failed.",
      });
    } finally {
      setClaimingAddr(null);
    }
  }

  return (
    <section className="ledger-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DED5C7]">
        <div>
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#23533A] font-semibold">
            Stage 02 · Meteora Dynamic Fee Sharing PDA
          </p>
          <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-0.5">
            Immutable Stakeholder Split Ledger
          </h2>
          <p className="text-xs text-[#6B5A50] mt-1">
            Fixed 2–5 wallet allocation set permanently on-chain at creation.
            Zero-balance claims are blocked to prevent Meteora checkpoint burn.
          </p>
        </div>

        <div className="text-right font-mono-tabular">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A786D]">
            Total Vault Inflows
          </p>
          <p className="text-xl font-semibold text-[#23533A]">
            {formatUsdc(dfsState?.totalFundedFee ?? 0n)} {tranche.quoteSymbol}
          </p>
          <a
            href={explorerAddressUrl(tranche.dfsVaultPda)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-[#6B5A50] hover:text-[#A84423]"
          >
            PDA: {shortenAddress(tranche.dfsVaultPda, 6)}
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`mt-4 p-3 text-xs flex items-center justify-between border ${
            statusMsg.type === "ok"
              ? "bg-[#EAF2EC] border-[#23533A]/30 text-[#23533A]"
              : "bg-[#A84423]/5 border-[#A84423]/30 text-[#A84423]"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {statusMsg.type === "ok" && <CheckCircle2 className="w-3.5 h-3.5" />}
            {statusMsg.text}
          </span>
          {statusMsg.sig && (
            <a
              href={explorerTxUrl(statusMsg.sig)}
              target="_blank"
              rel="noreferrer"
              className="font-mono-tabular underline inline-flex items-center gap-1"
            >
              Explorer <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="dfs-ledger-caption"
        className="table-wrapper mt-5 border border-[#DED5C7]"
      >
        <table>
          <caption id="dfs-ledger-caption" className="sr-only">
            Meteora Dynamic Fee Sharing immutable recipient breakdown
          </caption>
          <thead>
            <tr className="text-left font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7]">
                Stakeholder Role
              </th>
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7]">
                Immutable Wallet
              </th>
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                Split (bps)
              </th>
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                Claimed
              </th>
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                Unclaimed
              </th>
              <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DED5C7] text-xs">
            {tranche.recipients.map((rec) => {
              const chainEntry = dfsState?.users.find(
                (u) => u.address === rec.address
              );
              const claimed = chainEntry?.feeClaimed ?? 0n;
              const unclaimed = chainEntry?.feeUnclaimed ?? 0n;
              const isConnectedRecipient = connectedAddr === rec.address;
              const canClaim = isConnectedRecipient && unclaimed > 0n;

              return (
                <tr key={rec.address} className="bg-[#FBF9F4] hover:bg-[#F6F2EA]">
                  <th
                    scope="row"
                    className="px-4 py-3.5 text-left font-medium text-[#1F1713]"
                  >
                    <div className="flex items-center gap-2">
                      <span>{rec.label}</span>
                      {rec.isHolderPool && (
                        <span className="font-mono-tabular text-[9px] uppercase tracking-[0.12em] px-1.5 py-0.5 bg-[#FAF1DF] text-[#9A6B16] border border-[#9A6B16]/30">
                          Feeds Merkle Epochs
                        </span>
                      )}
                    </div>
                  </th>
                  <td className="px-4 py-3.5 font-mono-tabular text-[#6B5A50]">
                    <a
                      href={explorerAddressUrl(rec.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#A84423]"
                    >
                      {shortenAddress(rec.address, 6)}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </td>
                  <td className="px-4 py-3.5 font-mono-tabular text-right text-[#1F1713]">
                    {(rec.shareBps / 100).toFixed(2)}%{" "}
                    <span className="text-[#8A786D]">({rec.shareBps})</span>
                  </td>
                  <td className="px-4 py-3.5 font-mono-tabular text-right text-[#6B5A50]">
                    {formatUsdc(claimed)} {tranche.quoteSymbol}
                  </td>
                  <td className="px-4 py-3.5 font-mono-tabular text-right font-semibold text-[#23533A]">
                    {formatUsdc(unclaimed)} {tranche.quoteSymbol}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      disabled={!canClaim || claimingAddr === rec.address}
                      title={
                        !isConnectedRecipient
                          ? "Connect this recipient wallet to claim"
                          : unclaimed === 0n
                            ? "Blocked at 0 USDC to prevent Meteora DFS checkpoint burn"
                            : "Claim USDC from Meteora DFS vault"
                      }
                      onClick={() => handleClaim(rec.address, unclaimed, rec.label)}
                      className="px-3 py-1.5 font-mono-tabular text-[11px] uppercase tracking-[0.12em] bg-[#1F1713] hover:bg-[#A84423] disabled:bg-[#DED5C7] disabled:text-[#8A786D] text-[#FBF9F4] transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {claimingAddr === rec.address
                        ? "Claiming…"
                        : unclaimed === 0n
                          ? "0 Claimable"
                          : isConnectedRecipient
                            ? "Claim USDC"
                            : "Wallet Mismatch"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] text-[#8A786D] inline-flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-[#23533A]" />
        Immutable on-chain via Meteora Dynamic Fee Sharing (
        <code className="font-mono-tabular">dfsdo2Uq…DPzh</code>).
      </p>
    </section>
  );
}
