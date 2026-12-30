import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { WalletProviderShell } from "@/components/WalletProvider";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kokoa Ledger — Cocoa Co-op Offtake Desk on Meteora Devnet",
  description:
    "Fractionalized specialty cocoa pre-harvest offtake contracts on Solana devnet. Powered by Meteora Dynamic Bonding Curve, DAMM v2, Dynamic Fee Sharing, and trustless Anchor Merkle receipts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased selection:bg-[#A84423] selection:text-[#FBF9F4]">
        <WalletProviderShell>{children}</WalletProviderShell>
      </body>
    </html>
  );
}
