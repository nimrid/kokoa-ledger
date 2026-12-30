"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { CheckCircle2, ExternalLink, KeyRound } from "lucide-react";
import {
  buildClaimReceiptTx,
  fetchClaimStatusOnChain,
} from "@/lib/anchor/distributor";
import {
  explorerAddressUrl,
  explorerTxUrl,
  formatUsdc,
  shortenAddress,
} from "@/lib/constants";
import { confirmSignature } from "@/lib/confirmTx";
import type { EpochRecord, TrancheRecord } from "@/lib/storage";

interface EpochClaimsTableProps {
  tranche: TrancheRecord;
  epochs: EpochRecord[];
  onTxConfirmed: (label: string, signature: string) => Promise<void>;
}

interface HolderProofState {
  eligible: boolean;
  claimedOnChain: boolean;
  index?: number;
  amount?: string;
  tokenBalance?: string;
  proofHex?: string[];
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function EpochClaimsTable({
  tranche,
  epochs,
  onTxConfirmed,
}: EpochClaimsTableProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [proofMap, setProofMap] = useState<Record<number, HolderProofState>>({});
  const [claimingEpoch, setClaimingEpoch] = useState<number | null>(null);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
    sig?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadProofs() {
      if (!publicKey || epochs.length === 0) {
        setProofMap({});
        return;
      }
      const walletAddr = publicKey.toBase58();
      const next: Record<number, HolderProofState> = {};

      await Promise.all(
        epochs.map(async (ep) => {
          try {
            const [proofRes, status] = await Promise.all([
              fetch(
                `/api/proof/${tranche.baseMint}/${ep.epochIndex}/${walletAddr}`,
                { cache: "no-store" }
              ).then((r) => r.json()),
              fetchClaimStatusOnChain(
                connection,
                new PublicKey(ep.epochPda),
                publicKey
              ).catch(() => ({ claimed: false })),
            ]);

            next[ep.epochIndex] = {
              eligible: Boolean(proofRes.eligible),
              claimedOnChain: status.claimed,
              index: proofRes.entitlement?.index,
              amount: proofRes.entitlement?.amount,
              tokenBalance: proofRes.entitlement?.tokenBalance,
              proofHex: proofRes.proofHex,
            };
          } catch {
            next[ep.epochIndex] = { eligible: false, claimedOnChain: false };
          }
        })
      );

      if (!cancelled) setProofMap(next);
    }

    loadProofs();
    return () => {
      cancelled = true;
    };
  }, [publicKey, epochs, tranche.baseMint, connection]);

  async function handleClaimEpoch(ep: EpochRecord) {
    if (!publicKey) return;
    const p = proofMap[ep.epochIndex];
    if (!p?.eligible || p.claimedOnChain || p.index === undefined || !p.amount || !p.proofHex) {
      return;
    }

    setClaimingEpoch(ep.epochIndex);
    setNotice(null);
    try {
      const tx = buildClaimReceiptTx({
        claimant: publicKey,
        epochDistributor: new PublicKey(ep.epochPda),
        usdcMint: new PublicKey(tranche.quoteMint),
        index: BigInt(p.index),
        amount: BigInt(p.amount),
        proof: p.proofHex.map(hexToBytes),
      });

      const sig = await sendTransaction(tx, connection);
      await confirmSignature(connection, sig);
      await onTxConfirmed(
        `Merkle Receipt Claim (Epoch #${ep.epochIndex} · ${ep.shipmentRef})`,
        sig
      );
      setProofMap((prev) => ({
        ...prev,
        [ep.epochIndex]: { ...prev[ep.epochIndex], claimedOnChain: true },
      }));
      setNotice({
        type: "ok",
        text: `Claimed ${formatUsdc(p.amount)} ${tranche.quoteSymbol} from Epoch #${ep.epochIndex}`,
        sig,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Anchor Merkle claim failed.",
      });
    } finally {
      setClaimingEpoch(null);
    }
  }

  return (
    <section className="ledger-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DED5C7]">
        <div>
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#9A6B16] font-semibold">
            Stage 03 · Trustless Anchor Merkle Distributor
          </p>
          <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-0.5">
            Harvest Export Receipt Epochs
          </h2>
          <p className="text-xs text-[#6B5A50] mt-1">
            Each shipment epoch snapshots circulating {tranche.symbol} holders
            (excluding DBC &amp; DAMM v2 pool vaults) and publishes a Keccak-256
            Merkle root on-chain.
          </p>
        </div>
        <div className="font-mono-tabular text-xs text-[#6B5A50]">
          {publicKey ? (
            <span>Wallet: {shortenAddress(publicKey.toBase58(), 6)}</span>
          ) : (
            <span>Connect wallet to check eligibility</span>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`mt-4 p-3 text-xs flex items-center justify-between border ${
            notice.type === "ok"
              ? "bg-[#EAF2EC] border-[#23533A]/30 text-[#23533A]"
              : "bg-[#A84423]/5 border-[#A84423]/30 text-[#A84423]"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {notice.type === "ok" && <CheckCircle2 className="w-3.5 h-3.5" />}
            {notice.text}
          </span>
          {notice.sig && (
            <a
              href={explorerTxUrl(notice.sig)}
              target="_blank"
              rel="noreferrer"
              className="font-mono-tabular underline inline-flex items-center gap-1"
            >
              Explorer <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {epochs.length === 0 ? (
        <div className="mt-5 border border-dashed border-[#C8BBA6] bg-[#F6F2EA] p-8 text-center">
          <KeyRound className="w-6 h-6 text-[#8A786D] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#1F1713]">
            No harvest receipt epochs published yet for {tranche.symbol}.
          </p>
          <p className="text-xs text-[#6B5A50] mt-1 max-w-md mx-auto">
            Once export USDC receipts are funded into Meteora DFS, the co-op
            publishes a holder payout epoch from the Issuer Desk to unlock
            trustless Merkle claims here.
          </p>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="epochs-table-caption"
          className="table-wrapper mt-5 border border-[#DED5C7]"
        >
          <table>
            <caption id="epochs-table-caption" className="sr-only">
              Published Anchor Merkle receipt epochs
            </caption>
            <thead>
              <tr className="text-left font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
                <th scope="col" className="px-4 py-3 border-b border-[#DED5C7]">
                  Epoch &amp; Bill of Lading
                </th>
                <th scope="col" className="px-4 py-3 border-b border-[#DED5C7]">
                  Snapshot Slot
                </th>
                <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                  Total Holder Pool
                </th>
                <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                  Your Pro-Rata Share
                </th>
                <th scope="col" className="px-4 py-3 border-b border-[#DED5C7] text-right">
                  Claim
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DED5C7] text-xs">
              {epochs.map((ep) => {
                const p = proofMap[ep.epochIndex];
                return (
                  <tr
                    key={`${ep.trancheMint}-${ep.epochIndex}`}
                    className="bg-[#FBF9F4] hover:bg-[#F6F2EA]"
                  >
                    <th scope="row" className="px-4 py-3.5 text-left">
                      <p className="font-mono-tabular font-semibold text-[#1F1713]">
                        Epoch #{ep.epochIndex} · {ep.shipmentRef}
                      </p>
                      <a
                        href={explorerAddressUrl(ep.epochPda)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[#8A786D] hover:text-[#A84423]"
                      >
                        PDA {shortenAddress(ep.epochPda, 6)}
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </th>
                    <td className="px-4 py-3.5 font-mono-tabular text-[#6B5A50]">
                      #{ep.snapshotSlot.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-right text-[#1F1713]">
                      {formatUsdc(ep.totalAmount)} {tranche.quoteSymbol}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-right font-semibold text-[#23533A]">
                      {!publicKey
                        ? "—"
                        : p?.eligible && p.amount
                          ? `${formatUsdc(p.amount)} ${tranche.quoteSymbol}`
                          : "0.00"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {!publicKey ? (
                        <span className="font-mono-tabular text-[11px] text-[#8A786D]">
                          Connect wallet
                        </span>
                      ) : p?.claimedOnChain ? (
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] px-2.5 py-1 bg-[#EAF2EC] text-[#23533A] border border-[#23533A]/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Claimed
                        </span>
                      ) : p?.eligible ? (
                        <button
                          type="button"
                          disabled={claimingEpoch === ep.epochIndex}
                          onClick={() => handleClaimEpoch(ep)}
                          className="px-3.5 py-1.5 font-mono-tabular text-[11px] uppercase tracking-[0.12em] bg-[#A84423] hover:bg-[#8E3619] text-[#FBF9F4] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {claimingEpoch === ep.epochIndex
                            ? "Verifying Proof…"
                            : "Claim USDC"}
                        </button>
                      ) : (
                        <span className="font-mono-tabular text-[11px] text-[#8A786D]">
                          Not in snapshot
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
