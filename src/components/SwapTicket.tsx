"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ArrowDownUp, ExternalLink, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  buildDbcSwapTx,
  getDbcSwapQuote,
  resolveSwapVenue,
  type DbcPoolSummary,
} from "@/lib/meteora/dbc";
import { buildDammV2SwapTx, getDammV2SwapQuote } from "@/lib/meteora/dammv2";
import { explorerTxUrl, TRANCHE_TOKEN_DECIMALS, USDC_DECIMALS } from "@/lib/constants";
import { confirmSignature } from "@/lib/confirmTx";
import type { TrancheRecord } from "@/lib/storage";

interface SwapTicketProps {
  tranche: TrancheRecord | null;
  dbcState: DbcPoolSummary | null;
  onTxConfirmed: (label: string, signature: string) => Promise<void>;
}

export function SwapTicket({
  tranche,
  dbcState,
  onTxConfirmed,
}: SwapTicketProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amountInput, setAmountInput] = useState("25");
  const [slippageBps, setSlippageBps] = useState(100);
  const [quote, setQuote] = useState<{
    outDisplay: string;
    minOutAtomic: bigint;
    feeDisplay: string;
  } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [txResult, setTxResult] = useState<{ sig?: string; err?: string } | null>(null);

  const venue = tranche
    ? resolveSwapVenue({
        isMigrated: dbcState?.isMigrated ?? tranche.status === "graduated",
        curveComplete: dbcState?.curveComplete ?? tranche.status === "graduated",
        hasDammV2Pool: Boolean(tranche.dammV2Pool),
      })
    : "dbc";

  const quoteSymbol = tranche?.quoteSymbol ?? "tUSDC";
  const baseSymbol = tranche?.symbol ?? "ONDO-27A";

  useEffect(() => {
    let cancelled = false;
    async function refreshQuote() {
      setQuote(null);
      setQuoteError(null);
      if (!tranche || venue === "needs_migration") return;
      const num = parseFloat(amountInput);
      if (!Number.isFinite(num) || num <= 0) return;

      const inDecimals = side === "buy" ? USDC_DECIMALS : TRANCHE_TOKEN_DECIMALS;
      const outDecimals = side === "buy" ? TRANCHE_TOKEN_DECIMALS : USDC_DECIMALS;
      const amountInAtomic = BigInt(Math.floor(num * 10 ** inDecimals));
      if (amountInAtomic <= 0n) return;

      try {
        if (venue === "dbc") {
          const q = await getDbcSwapQuote({
            poolAddress: tranche.dbcPool,
            amountIn: amountInAtomic,
            swapBaseForQuote: side === "sell",
            slippageBps,
          });
          if (!cancelled) {
            setQuote({
              outDisplay: (Number(q.outputAmount) / 10 ** outDecimals).toLocaleString(
                "en-US",
                { maximumFractionDigits: 4 }
              ),
              minOutAtomic: q.minimumAmountOut,
              feeDisplay: `${(Number(q.tradingFee) / 10 ** USDC_DECIMALS).toFixed(4)} ${quoteSymbol}`,
            });
          }
        } else if (venue === "damm_v2" && tranche.dammV2Pool) {
          const inputMint = side === "buy" ? tranche.quoteMint : tranche.baseMint;
          const q = await getDammV2SwapQuote({
            poolAddress: tranche.dammV2Pool,
            inputTokenMint: inputMint,
            amountIn: amountInAtomic,
            slippageBps,
          });
          if (!cancelled) {
            setQuote({
              outDisplay: (Number(q.outputAmount) / 10 ** outDecimals).toLocaleString(
                "en-US",
                { maximumFractionDigits: 4 }
              ),
              minOutAtomic: q.minimumAmountOut,
              feeDisplay: `${(Number(q.totalFee) / 10 ** USDC_DECIMALS).toFixed(4)} ${quoteSymbol}`,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setQuoteError(
            err instanceof Error ? err.message : "Unable to fetch devnet quote."
          );
        }
      }
    }

    const timer = setTimeout(refreshQuote, 320);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tranche, venue, side, amountInput, slippageBps, quoteSymbol]);

  async function handleSwap(e: React.FormEvent) {
    e.preventDefault();
    if (!tranche || !publicKey || !quote) return;

    setSubmitting(true);
    setTxResult(null);
    try {
      const inDecimals = side === "buy" ? USDC_DECIMALS : TRANCHE_TOKEN_DECIMALS;
      const amountInAtomic = BigInt(
        Math.floor(parseFloat(amountInput) * 10 ** inDecimals)
      );

      let tx;
      if (venue === "dbc") {
        tx = await buildDbcSwapTx({
          owner: publicKey,
          poolAddress: tranche.dbcPool,
          amountIn: amountInAtomic,
          minimumAmountOut: quote.minOutAtomic,
          swapBaseForQuote: side === "sell",
        });
      } else if (venue === "damm_v2" && tranche.dammV2Pool) {
        tx = await buildDammV2SwapTx({
          payer: publicKey,
          poolAddress: tranche.dammV2Pool,
          inputTokenMint: side === "buy" ? tranche.quoteMint : tranche.baseMint,
          outputTokenMint: side === "buy" ? tranche.baseMint : tranche.quoteMint,
          amountIn: amountInAtomic,
          minimumAmountOut: quote.minOutAtomic,
        });
      } else {
        throw new Error("Pool requires manual DAMM v2 migration before swapping.");
      }

      const sig = await sendTransaction(tx, connection);
      await confirmSignature(connection, sig);
      const label = `${venue === "dbc" ? "DBC" : "DAMM v2"} ${
        side === "buy" ? "Buy" : "Sell"
      } ${amountInput} ${side === "buy" ? quoteSymbol : baseSymbol}`;
      await onTxConfirmed(label, sig);
      setTxResult({ sig });
    } catch (err) {
      setTxResult({
        err: err instanceof Error ? err.message : "Swap transaction failed.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <aside className="ledger-panel p-5 sm:p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-4 border-b border-[#DED5C7]">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
              Execution Ticket
            </p>
            <h2 className="font-display text-xl font-medium text-[#1F1713] mt-0.5">
              Trade Tranche
            </h2>
          </div>
          <span
            className={`font-mono-tabular text-[10px] uppercase tracking-[0.12em] px-2 py-1 border ${
              venue === "damm_v2"
                ? "bg-[#EAF2EC] text-[#23533A] border-[#23533A]/30"
                : venue === "needs_migration"
                  ? "bg-[#FAF1DF] text-[#9A6B16] border-[#9A6B16]/30"
                  : "bg-[#F6F2EA] text-[#1F1713] border-[#C8BBA6]"
            }`}
          >
            {venue === "damm_v2"
              ? "Router: DAMM v2"
              : venue === "needs_migration"
                ? "Curve Complete"
                : "Router: Meteora DBC"}
          </span>
        </div>

        {!tranche ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-[#6B5A50]">
              No live devnet tranche deployed yet.
            </p>
            <p className="text-xs text-[#8A786D] leading-relaxed">
              Launch the flagship <strong>ONDO-27A</strong> Ondo Origin Cacao
              tranche from the Issuer Desk to initialize its Meteora DFS PDA
              vault and DBC pool on Solana devnet.
            </p>
            <Link
              href="/issuer"
              className="inline-block mt-2 px-4 py-2.5 bg-[#A84423] hover:bg-[#8E3619] text-[#FBF9F4] text-xs font-mono-tabular uppercase tracking-[0.14em] transition-colors"
            >
              Launch Pilot on Devnet →
            </Link>
          </div>
        ) : venue === "needs_migration" ? (
          <div className="my-5 border border-[#9A6B16]/40 bg-[#FAF1DF] p-4 space-y-2.5">
            <div className="flex items-start gap-2 text-[#9A6B16]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                  Bonding Curve Completed
                </p>
                <p className="text-xs text-[#6B5A50] mt-1 leading-relaxed">
                  DBC swaps are now closed. Because Meteora’s automatic
                  Migration Keeper only runs on mainnet, trigger manual DAMM v2
                  migration on the Issuer Desk to resume live trading.
                </p>
              </div>
            </div>
            <Link
              href="/issuer"
              className="inline-block px-3.5 py-2 bg-[#1F1713] text-[#FBF9F4] text-xs font-mono-tabular uppercase tracking-[0.12em]"
            >
              Open Issuer Desk to Migrate →
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSwap} className="mt-5 space-y-4">
            {/* Buy / Sell toggle */}
            <div className="grid grid-cols-2 border border-[#C8BBA6]">
              <button
                type="button"
                onClick={() => setSide("buy")}
                className={`py-2 text-xs font-mono-tabular uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                  side === "buy"
                    ? "bg-[#1F1713] text-[#FBF9F4] font-semibold"
                    : "bg-[#F6F2EA] text-[#6B5A50] hover:text-[#1F1713]"
                }`}
              >
                Buy {baseSymbol}
              </button>
              <button
                type="button"
                onClick={() => setSide("sell")}
                className={`py-2 text-xs font-mono-tabular uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                  side === "sell"
                    ? "bg-[#A84423] text-[#FBF9F4] font-semibold"
                    : "bg-[#F6F2EA] text-[#6B5A50] hover:text-[#1F1713]"
                }`}
              >
                Sell {baseSymbol}
              </button>
            </div>

            {/* Amount input */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#6B5A50] mb-1.5">
                <label htmlFor="swap-amount">
                  Pay ({side === "buy" ? quoteSymbol : baseSymbol})
                </label>
                <span>Slippage: {(slippageBps / 100).toFixed(1)}%</span>
              </div>
              <div className="flex items-center border border-[#C8BBA6] bg-[#F6F2EA] px-3 py-2.5 focus-within:border-[#1F1713]">
                <input
                  id="swap-amount"
                  type="number"
                  step="any"
                  min="0"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full bg-transparent font-mono-tabular text-lg font-medium text-[#1F1713] outline-none"
                  placeholder="0.00"
                />
                <span className="font-mono-tabular text-xs font-semibold text-[#6B5A50] pl-2">
                  {side === "buy" ? quoteSymbol : baseSymbol}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-2">
                {["10", "25", "50", "100"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(preset)}
                    className="px-2 py-0.5 text-[10px] font-mono-tabular border border-[#DED5C7] bg-[#F6F2EA] hover:border-[#1F1713] text-[#6B5A50] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSlippageBps((s) => (s === 100 ? 200 : 100))}
                  className="ml-auto text-[10px] font-mono-tabular text-[#8A786D] hover:text-[#1F1713] cursor-pointer"
                >
                  Slippage {slippageBps / 100}%
                </button>
              </div>
            </div>

            {/* Output quote box */}
            <div className="border border-[#DED5C7] bg-[#EFE9DC]/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#6B5A50] inline-flex items-center gap-1">
                  <ArrowDownUp className="w-3 h-3" />
                  Estimated Receive
                </span>
                <span className="font-mono-tabular font-semibold text-[#1F1713]">
                  {quote
                    ? `${quote.outDisplay} ${side === "buy" ? baseSymbol : quoteSymbol}`
                    : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#6B5A50]">
                <span>Quote-Token Fee → DFS Vault</span>
                <span>{quote ? quote.feeDisplay : "—"}</span>
              </div>
            </div>

            {quoteError && (
              <p className="text-xs text-[#A84423] font-mono-tabular">
                {quoteError}
              </p>
            )}

            <button
              type="submit"
              disabled={!publicKey || !quote || submitting}
              className="w-full py-3 bg-[#A84423] hover:bg-[#8E3619] disabled:bg-[#C8BBA6] text-[#FBF9F4] text-xs font-mono-tabular uppercase tracking-[0.16em] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {!publicKey
                ? "Connect Devnet Wallet to Trade"
                : submitting
                  ? "Signing & Confirming…"
                  : `${side === "buy" ? "Buy" : "Sell"} ${baseSymbol} on ${
                      venue === "dbc" ? "Meteora DBC" : "DAMM v2"
                    }`}
            </button>

            {txResult?.sig && (
              <div className="border border-[#23533A]/30 bg-[#EAF2EC] p-3 text-xs text-[#23533A] flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Swap confirmed
                </span>
                <a
                  href={explorerTxUrl(txResult.sig)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-tabular underline"
                >
                  Explorer
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            {txResult?.err && (
              <p className="text-xs text-[#A84423] border border-[#A84423]/30 bg-[#A84423]/5 p-2.5">
                {txResult.err}
              </p>
            )}
          </form>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-[#DED5C7] text-[11px] text-[#8A786D] leading-relaxed">
        Holding <strong className="text-[#1F1713]">{baseSymbol}</strong> at each
        harvest snapshot entitles your wallet to claim pro-rata USDC export
        receipts on{" "}
        <Link href="/claims" className="text-[#A84423] underline underline-offset-2">
          Vault &amp; Claims
        </Link>
        .
      </div>
    </aside>
  );
}
