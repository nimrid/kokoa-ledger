"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Droplets, ScrollText, Check, AlertCircle } from "lucide-react";
import { explorerTxUrl } from "@/lib/constants";
import type { LedgerTxSignature } from "@/lib/storage";
import { AuditDrawer } from "./AuditDrawer";

interface MastheadProps {
  signatures?: LedgerTxSignature[];
  trancheSymbol?: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/desk", label: "Trade Desk" },
  { href: "/claims", label: "Vault & Claims" },
  { href: "/issuer", label: "Issuer Desk" },
];

export function Masthead({ signatures = [], trancheSymbol }: MastheadProps) {
  const pathname = usePathname();
  const { publicKey } = useWallet();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [faucetNotice, setFaucetNotice] = useState<{
    type: "ok" | "err";
    text: string;
    sig?: string;
  } | null>(null);

  async function handleFaucet() {
    if (!publicKey) {
      setFaucetNotice({
        type: "err",
        text: "Connect a Solana devnet wallet first.",
      });
      return;
    }
    setFaucetLoading(true);
    setFaucetNotice(null);
    try {
      const res = await fetch("/api/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: publicKey.toBase58() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFaucetNotice({ type: "err", text: data.error || "Faucet failed." });
      } else {
        setFaucetNotice({
          type: "ok",
          text: `Minted ${data.amount} tUSDC`,
          sig: data.signature,
        });
      }
    } catch {
      setFaucetNotice({ type: "err", text: "Network error calling faucet." });
    } finally {
      setFaucetLoading(false);
    }
  }

  return (
    <>
      <header className="border-b border-[#DED5C7] bg-[#FBF9F4]">
        <div className="max-w-[1340px] mx-auto px-5 sm:px-8">
          {/* Top thin commodity-wire strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-[#DED5C7]/70 text-[11px] font-mono-tabular text-[#6B5A50]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-[#23533A] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#23533A]" />
                SOLANA DEVNET
              </span>
              <span className="text-[#C8BBA6]">|</span>
              <span>METEORA DBC · DAMM v2 · DFS</span>
              <span className="hidden md:inline text-[#C8BBA6]">|</span>
              <span className="hidden md:inline">ANCHOR MERKLE RECEIPTS</span>
            </div>
            <div className="flex items-center gap-3">
              {faucetNotice && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    faucetNotice.type === "ok"
                      ? "text-[#23533A]"
                      : "text-[#A84423]"
                  }`}
                >
                  {faucetNotice.type === "ok" ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <AlertCircle className="w-3 h-3" />
                  )}
                  {faucetNotice.sig ? (
                    <a
                      href={explorerTxUrl(faucetNotice.sig)}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      {faucetNotice.text}
                    </a>
                  ) : (
                    faucetNotice.text
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={handleFaucet}
                disabled={faucetLoading}
                className="inline-flex items-center gap-1.5 text-[#1F1713] hover:text-[#A84423] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Droplets className="w-3 h-3 text-[#A84423]" />
                {faucetLoading ? "Minting…" : "Faucet 250 tUSDC"}
              </button>
            </div>
          </div>

          {/* Main editorial masthead */}
          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-baseline gap-8">
              <Link href="/" className="group flex items-baseline gap-2.5">
                <span className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#1F1713]">
                  Kokoa Ledger
                </span>
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.2em] text-[#8A786D]">
                  Offtake Desk
                </span>
              </Link>

              <nav aria-label="Primary navigation" className="flex items-center gap-1">
                {NAV_ITEMS.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`px-3 py-1.5 text-sm transition-colors border-b-2 ${
                        active
                          ? "border-[#A84423] text-[#1F1713] font-semibold"
                          : "border-transparent text-[#6B5A50] hover:text-[#1F1713]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 border border-[#C8BBA6] bg-[#F6F2EA] hover:bg-[#EFE9DC] text-xs font-mono-tabular text-[#1F1713] transition-colors cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5 text-[#6B5A50]" />
                Audit Log
                <span className="px-1.5 py-0.2 bg-[#DED5C7] text-[#1F1713] text-[10px]">
                  {signatures.length}
                </span>
              </button>
              <WalletMultiButton />
            </div>
          </div>
        </div>
      </header>

      <AuditDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        signatures={signatures}
        trancheSymbol={trancheSymbol}
      />
    </>
  );
}
