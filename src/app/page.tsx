import { TrendingDashboard } from "@/components/TrendingDashboard";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 font-sans dark:bg-black">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-12">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
            TrendClone
          </h1>
          <p className="max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
            Live trending tokens from pump.fun, cloned straight onto Raydium CPMM pools — Solana
            mainnet only. No bonding curve, no LaunchLab: every clone is born migrated. No platform
            fee, no payment logic: your wallet pays network fees, rent and Raydium&apos;s
            pool-creation fee only.
          </p>
        </header>
        <TrendingDashboard />
      </main>
    </div>
  );
}