import { TrendingDashboard } from "@/components/TrendingDashboard";
import { WalletButton } from "@/components/WalletButton";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-ink">
      <header className="sticky top-0 z-40 border-b border-edge bg-ink/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3.5">
            <div
              aria-hidden
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 shadow-[0_0_24px_-6px_rgb(201_250_75/0.5)]"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-accent"
              >
                <path d="M3 17l5-6 4 4 6-8 3 4" />
                <circle cx="18" cy="7" r="1.6" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div>
              <h1 className="font-mono text-lg font-bold uppercase leading-none tracking-[0.14em] text-paper">
                Trend<span className="text-accent">Clone</span>
              </h1>
              <p className="mt-1.5 max-w-xl text-xs leading-snug text-fog">
                Live trending pump.fun tokens, cloned straight onto Raydium CPMM pools — Solana
                mainnet only. Born migrated. Zero platform fee: you pay network fees, rent and
                Raydium&apos;s pool-creation fee only.
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <WalletButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        <TrendingDashboard />
      </main>

      <footer className="border-t border-edge px-5 py-5">
        <p className="mx-auto max-w-6xl text-[11px] leading-relaxed text-fog">
          TrendClone is an unofficial tool. Every clone is a separate, unaffiliated token labeled
          &ldquo;Unofficial&rdquo; on-chain — not associated with the original project, its
          creators, pump.fun or Raydium. Nothing here is financial advice; cloned tokens are
          high-risk.
        </p>
      </footer>
    </div>
  );
}