import React from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Masthead } from "@/components/Masthead";
import {
  COCOA_DISTRIBUTOR_PROGRAM_ID,
  DAMM_V2_PROGRAM_ID,
  DBC_PROGRAM_ID,
  DFS_PROGRAM_ID,
  explorerAddressUrl,
  shortenAddress,
} from "@/lib/constants";

const STEPS = [
  {
    num: "01",
    title: "A cocoa co-op lists its upcoming harvest",
    body: "Instead of taking a high-interest local advance, a vetted cooperative launches a fixed harvest batch on Solana and locks a permanent payout split across 2–5 wallets—covering farm operations, export logistics, quality grading, and backers.",
  },
  {
    num: "02",
    title: "Backers fund upfront in USDC and trade freely",
    body: "Diaspora investors, specialty buyers, and traders buy shares of the harvest tranche in USDC on a Meteora bonding curve. When the funding goal is reached, working capital is released to the co-op and open trading continues on Meteora DAMM v2.",
  },
  {
    num: "03",
    title: "Export receipts flow straight back on-chain",
    body: "When the cocoa ships and the buyer settles in USDC, the payment goes into Meteora’s immutable fee-sharing vault. Every token holder can then claim their exact pro-rata share directly to their wallet—no middlemen, no opaque spreadsheets.",
  },
];

const LIVE_CONTRACTS = [
  {
    name: "Meteora Bonding Curve (DBC)",
    address: DBC_PROGRAM_ID.toBase58(),
    role: "Upfront harvest raise & price discovery",
  },
  {
    name: "Meteora DAMM v2",
    address: DAMM_V2_PROGRAM_ID.toBase58(),
    role: "Post-graduation secondary liquidity",
  },
  {
    name: "Meteora Dynamic Fee Sharing",
    address: DFS_PROGRAM_ID.toBase58(),
    role: "Immutable 2–5 wallet USDC split vault",
  },
  {
    name: "Kokoa Merkle Receipt Distributor",
    address: COCOA_DISTRIBUTOR_PROGRAM_ID.toBase58(),
    role: "Trustless pro-rata holder claims",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Masthead />

      <main className="flex-1 max-w-[1340px] w-full mx-auto px-5 sm:px-8 py-10 sm:py-14 space-y-14">
        {/* Editorial Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start border-b border-[#DED5C7] pb-12">
          <div className="lg:col-span-8 space-y-6">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#A84423] font-semibold">
              Pre-Harvest Cocoa Financing · Settled in USDC on Solana Devnet
            </p>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-tight text-[#1F1713] leading-[1.06]">
              Upfront capital for cocoa cooperatives. Real export cash flows for
              backers.
            </h1>

            <p className="text-base sm:text-lg text-[#6B5A50] max-w-2xl leading-relaxed">
              Specialty cocoa farmers often wait 60 to 90 days for export buyers
              to pay—forcing them into predatory local loans.{" "}
              <strong className="font-medium text-[#1F1713]">
                Kokoa Ledger
              </strong>{" "}
              lets a vetted cooperative raise working capital upfront in USDC,
              while future export receipts automatically flow back on-chain for
              token holders to claim directly.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/desk"
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#A84423] hover:bg-[#8E3619] text-[#FBF9F4] font-mono-tabular text-xs uppercase tracking-[0.16em] font-semibold transition-colors"
              >
                Open Trade Desk
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/issuer"
                className="inline-flex items-center gap-2 px-6 py-3 border border-[#1F1713] bg-[#FBF9F4] hover:bg-[#EFE9DC] text-[#1F1713] font-mono-tabular text-xs uppercase tracking-[0.16em] font-medium transition-colors"
              >
                Launch a Harvest Tranche
              </Link>
              <Link
                href="/claims"
                className="px-3 py-3 font-mono-tabular text-xs uppercase tracking-[0.14em] text-[#6B5A50] hover:text-[#1F1713] underline underline-offset-4"
              >
                View Vault &amp; Claims
              </Link>
            </div>
          </div>

          {/* Right-hand Editorial Lot Specimen Card */}
          <aside className="lg:col-span-4 ledger-panel p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#DED5C7] pb-3">
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
                Flagship Pilot Lot
              </span>
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 bg-[#EAF2EC] text-[#23533A] border border-[#23533A]/25">
                ONDO-27A
              </span>
            </div>

            <div>
              <h2 className="font-display text-2xl font-medium text-[#1F1713] leading-snug">
                Ondo Origin Cacao Co-op
              </h2>
              <p className="text-xs text-[#6B5A50] mt-1">
                Idanre &amp; Ile-Oluji, Ondo State, Nigeria · Main Crop 2027
              </p>
            </div>

            <dl className="divide-y divide-[#DED5C7] border-y border-[#DED5C7] text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[#6B5A50]">Contracted Harvest</dt>
                <dd className="font-mono-tabular font-semibold text-[#1F1713]">
                  45 Metric Tons · Grade-1
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[#6B5A50]">Settlement Currency</dt>
                <dd className="font-mono-tabular font-semibold text-[#1F1713]">
                  USDC (Solana Devnet)
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[#6B5A50]">Stakeholder Split</dt>
                <dd className="font-mono-tabular font-semibold text-[#1F1713]">
                  2–5 Immutable Wallets
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[#6B5A50]">Holder Payouts</dt>
                <dd className="font-mono-tabular font-semibold text-[#23533A]">
                  Direct On-Chain Claim
                </dd>
              </div>
            </dl>

            <p className="text-[11px] text-[#8A786D] leading-relaxed">
              Need test funds? Connect any Solana devnet wallet and click{" "}
              <strong className="text-[#1F1713]">Faucet 250 tUSDC</strong> in
              the top bar to try the entire flow end-to-end.
            </p>
          </aside>
        </section>

        {/* Plain-English Problem vs Solution */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="ledger-panel p-6 sm:p-7">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#8A786D]">
              The Problem Today
            </p>
            <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-1.5">
              Great harvests, predatory financing.
            </h2>
            <p className="text-sm text-[#6B5A50] mt-3 leading-relaxed">
              Emerging-market cocoa cooperatives produce some of the world’s
              most valuable agricultural exports, yet still struggle to pay
              farmers on delivery. Waiting months for export wires leaves them
              choosing between high-cost middlemen or delayed harvests.
            </p>
          </div>

          <div className="ledger-panel p-6 sm:p-7 border-l-2 border-l-[#23533A]">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#23533A] font-semibold">
              What Kokoa Ledger Changes
            </p>
            <h2 className="font-display text-2xl font-medium text-[#1F1713] mt-1.5">
              Transparent working capital, settled automatically.
            </h2>
            <p className="text-sm text-[#6B5A50] mt-3 leading-relaxed">
              By turning a single pre-harvest offtake contract into a tradeable
              USDC tranche, communities and diaspora backers can fund the
              harvest upfront—while every dollar of trading fees and export
              proceeds is accounted for and claimable in the open on Solana.
            </p>
          </div>
        </section>

        {/* How It Works in 3 Plain Steps */}
        <section className="space-y-6">
          <div className="border-b border-[#DED5C7] pb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
                Step by Step
              </p>
              <h2 className="font-display text-3xl font-medium text-[#1F1713] mt-0.5">
                How it works in plain terms
              </h2>
            </div>
            <Link
              href="/desk"
              className="font-mono-tabular text-xs text-[#A84423] hover:text-[#8E3619] underline underline-offset-4"
            >
              Inspect live curve &amp; pipeline →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {STEPS.map((step) => (
              <article
                key={step.num}
                className="ledger-panel p-6 flex flex-col justify-between"
              >
                <div>
                  <span className="font-mono-tabular text-xs font-semibold text-[#A84423] tracking-[0.18em]">
                    STEP {step.num}
                  </span>
                  <h3 className="font-display text-xl font-medium text-[#1F1713] mt-2 leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#6B5A50] mt-3 leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Who It's For */}
        <section className="ledger-panel p-6 sm:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 divide-y md:divide-y-0 md:divide-x divide-[#DED5C7]">
            <div className="space-y-2.5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#A84423] font-semibold">
                For Cooperatives &amp; Export Aggregators
              </p>
              <h3 className="font-display text-2xl font-medium text-[#1F1713]">
                Raise harvest capital without predatory deals
              </h3>
              <p className="text-sm text-[#6B5A50] leading-relaxed">
                Issue a fixed tranche ahead of harvest, lock transparent splits
                for farm operations, logistics, and quality inspection, and
                settle export buyers’ USDC payments on-chain in one click.
              </p>
            </div>

            <div className="pt-6 md:pt-0 md:pl-8 space-y-2.5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#23533A] font-semibold">
                For Diaspora Backers &amp; Commodity Traders
              </p>
              <h3 className="font-display text-2xl font-medium text-[#1F1713]">
                Real-world cash flows uncorrelated with crypto hype
              </h3>
              <p className="text-sm text-[#6B5A50] leading-relaxed">
                Back a real specialty cocoa harvest, trade secondary liquidity
                on Meteora as the export date approaches, and claim your exact
                pro-rata share of USDC export receipts directly from the vault.
              </p>
            </div>
          </div>
        </section>

        {/* Verified On-Chain Infrastructure Strip */}
        <section className="border-t border-[#DED5C7] pt-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
              Verified Live Programs on Solana Devnet
            </p>
            <span className="font-mono-tabular text-[11px] text-[#23533A]">
              100% real devnet transactions · Zero simulated swaps
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {LIVE_CONTRACTS.map((c) => (
              <a
                key={c.name}
                href={explorerAddressUrl(c.address)}
                target="_blank"
                rel="noreferrer"
                className="border border-[#DED5C7] bg-[#FBF9F4] hover:border-[#1F1713] p-4 transition-colors block"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1F1713]">
                    {c.name}
                  </p>
                  <ExternalLink className="w-3 h-3 text-[#8A786D] shrink-0" />
                </div>
                <p className="text-[11px] text-[#6B5A50] mt-1">{c.role}</p>
                <p className="font-mono-tabular text-[11px] text-[#A84423] mt-2">
                  {shortenAddress(c.address, 6)}
                </p>
              </a>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
