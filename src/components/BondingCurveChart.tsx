"use client";

import React from "react";
import { formatUsdc } from "@/lib/constants";

interface BondingCurveChartProps {
  quoteReserveAtomic: bigint;
  migrationThresholdAtomic: bigint;
  migrationFeePercent: number;
  progressPercent: number;
  quoteSymbol: string;
  status: "bonding" | "graduated" | "preview";
}

export function BondingCurveChart({
  quoteReserveAtomic,
  migrationThresholdAtomic,
  migrationFeePercent,
  progressPercent,
  quoteSymbol,
  status,
}: BondingCurveChartProps) {
  const clamped = Math.max(0, Math.min(100, progressPercent));
  const thresholdUsdc = Number(migrationThresholdAtomic) / 1e6;
  const raisedUsdc = Number(quoteReserveAtomic) / 1e6;
  const workingCapitalUsdc = thresholdUsdc * (migrationFeePercent / 100);
  const protocolMigFeeUsdc = thresholdUsdc * 0.002;
  const dammLiquiditySeedUsdc = Math.max(
    0,
    thresholdUsdc - workingCapitalUsdc - protocolMigFeeUsdc
  );

  // Build smooth convex bonding curve path in viewBox 0..640 x 0..220
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const chartW = 640 - padL - padR;
  const chartH = 220 - padT - padB;

  const samples = 40;
  const points: Array<{ x: number; y: number; pct: number }> = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples; // 0..1
    const x = padL + t * chartW;
    // Convex price curve: y rises smoothly from bottom-left to top-right
    const normPrice = 0.12 + 0.88 * Math.pow(t, 1.65);
    const y = padT + chartH * (1 - normPrice);
    points.push({ x, y, pct: t * 100 });
  }

  const fullPath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const activeCount = Math.max(1, Math.round((clamped / 100) * samples));
  const activePoints = points.slice(0, activeCount + 1);
  const activePath = activePoints
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const currentPt = activePoints[activePoints.length - 1];
  const areaPath = `${activePath} L ${currentPt.x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${padL} ${(padT + chartH).toFixed(1)} Z`;

  return (
    <section className="ledger-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DED5C7]">
        <div>
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.18em] text-[#6B5A50]">
            Meteora Dynamic Bonding Curve · Quote-Token Pricing
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-medium text-[#1F1713] mt-0.5">
            Pre-Harvest Capital Curve &amp; Graduation Schedule
          </h2>
        </div>
        <div className="text-right font-mono-tabular">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#6B5A50]">
            Curve Progress
          </p>
          <p className="text-2xl font-semibold text-[#1F1713]">
            {clamped.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* SVG Editorial Chart */}
      <div className="mt-4">
        <svg
          viewBox="0 0 640 220"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={`Bonding curve at ${clamped.toFixed(1)}% progress`}
        >
          {/* Horizontal hairline grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + chartH * (1 - frac);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + chartW}
                  y2={y}
                  stroke="#DED5C7"
                  strokeWidth="1"
                  strokeDasharray={frac === 0 ? undefined : "2 4"}
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#8A786D] text-[9px]"
                  style={{ fontFamily: "var(--font-mono), monospace" }}
                >
                  {Math.round(frac * 100)}%
                </text>
              </g>
            );
          })}

          {/* Graduation threshold vertical marker */}
          <line
            x1={padL + chartW}
            y1={padT}
            x2={padL + chartW}
            y2={padT + chartH}
            stroke="#23533A"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <text
            x={padL + chartW - 4}
            y={padT - 5}
            textAnchor="end"
            className="fill-[#23533A] text-[9px] font-medium"
            style={{ fontFamily: "var(--font-mono), monospace" }}
          >
            DAMM v2 GRADUATION ({thresholdUsdc.toLocaleString()} {quoteSymbol})
          </text>

          {/* Filled progress area */}
          <path d={areaPath} fill="#A84423" fillOpacity="0.11" />

          {/* Full dashed curve */}
          <path
            d={fullPath}
            fill="none"
            stroke="#C8BBA6"
            strokeWidth="1.75"
            strokeDasharray="4 4"
          />

          {/* Realized curve */}
          <path
            d={activePath}
            fill="none"
            stroke="#A84423"
            strokeWidth="2.5"
          />

          {/* Current point marker */}
          <circle
            cx={currentPt.x}
            cy={currentPt.y}
            r="5"
            fill="#FBF9F4"
            stroke="#A84423"
            strokeWidth="2.5"
          />

          {/* X-axis labels */}
          <text
            x={padL}
            y={208}
            className="fill-[#6B5A50] text-[9px]"
            style={{ fontFamily: "var(--font-mono), monospace" }}
          >
            0 {quoteSymbol}
          </text>
          <text
            x={padL + chartW / 2}
            y={208}
            textAnchor="middle"
            className="fill-[#6B5A50] text-[9px]"
            style={{ fontFamily: "var(--font-mono), monospace" }}
          >
            {Math.round(thresholdUsdc / 2).toLocaleString()} {quoteSymbol}
          </text>
          <text
            x={padL + chartW}
            y={208}
            textAnchor="end"
            className="fill-[#6B5A50] text-[9px]"
            style={{ fontFamily: "var(--font-mono), monospace" }}
          >
            {thresholdUsdc.toLocaleString()} {quoteSymbol}
          </text>
        </svg>
      </div>

      {/* Explicit Working Capital vs DAMM v2 Liquidity Breakdown (Option 1A truth) */}
      <div className="mt-4 pt-4 border-t border-[#DED5C7] grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="border-l-2 border-[#A84423] pl-3">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
            Raised on Curve
          </p>
          <p className="font-mono-tabular text-lg font-semibold text-[#1F1713] mt-0.5">
            {formatUsdc(quoteReserveAtomic)} {quoteSymbol}
          </p>
          <p className="text-[11px] text-[#8A786D] mt-0.5">
            of {thresholdUsdc.toLocaleString()} {quoteSymbol} target
          </p>
        </div>

        <div className="border-l-2 border-[#23533A] pl-3">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
            Upfront Working Capital ({migrationFeePercent}%)
          </p>
          <p className="font-mono-tabular text-lg font-semibold text-[#23533A] mt-0.5">
            {workingCapitalUsdc.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {quoteSymbol}
          </p>
          <p className="text-[11px] text-[#8A786D] mt-0.5">
            Released to DFS PDA at graduation
          </p>
        </div>

        <div className="border-l-2 border-[#9A6B16] pl-3">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#6B5A50]">
            DAMM v2 Liquidity Seed
          </p>
          <p className="font-mono-tabular text-lg font-semibold text-[#1F1713] mt-0.5">
            {dammLiquiditySeedUsdc.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {quoteSymbol}
          </p>
          <p className="text-[11px] text-[#8A786D] mt-0.5">
            {status === "graduated"
              ? "Active on Meteora DAMM v2"
              : "Locked LP after 0.2% Meteora fee"}
          </p>
        </div>
      </div>

      {/* Linear progress rail */}
      <div className="mt-4 h-1.5 w-full bg-[#EFE9DC] overflow-hidden">
        <div
          className="h-full bg-[#A84423] transition-all duration-300"
          style={{ width: `${clamped}%` }}
        />
      </div>
      {raisedUsdc > 0 && (
        <p className="mt-2 font-mono-tabular text-[11px] text-[#6B5A50]">
          Live Solana Devnet state · CollectFeeMode: QuoteToken ({quoteSymbol} only)
        </p>
      )}
    </section>
  );
}
