"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import type { GraduatedCoin, GraduatedSnapshot } from "@/lib/pumpfun/graduated";
import type { TrendingCategory, TrendingCoin, TrendingSnapshot } from "@/lib/pumpfun/trending";
import { CloneDialog } from "./CloneDialog";
import { GraduatedTable } from "./GraduatedTable";
import { MigratedClones } from "./MigratedClones";
import { PhantomHint } from "./PhantomHint";
import { TrendingTable } from "./TrendingTable";

const POLL_MS = 15_000;

type TabId = TrendingCategory | "marketcap";

const TABS: { id: TabId; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "new", label: "New" },
  { id: "marketcap", label: "Top Market Cap" },
];

export function TrendingDashboard() {
  const { connected } = useWallet();
  const [category, setCategory] = useState<TabId>("trending");
  const [snapshot, setSnapshot] = useState<TrendingSnapshot | null>(null);
  const [graduated, setGraduated] = useState<GraduatedSnapshot | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<TrendingCoin | GraduatedCoin | null>(null);
  const [migratedKey, setMigratedKey] = useState(0);

  const load = useCallback(async (cat: TabId) => {
    try {
      if (cat === "marketcap") {
        const res = await fetch("/api/graduated", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setGraduated((await res.json()) as GraduatedSnapshot);
      } else {
        const res = await fetch(`/api/trending?category=${cat}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSnapshot((await res.json()) as TrendingSnapshot);
      }
      setFetchError(null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const initial = setTimeout(() => void load(category), 0);
    const id = setInterval(() => void load(category), POLL_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [category, load]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <h2 className="text-base font-semibold">
            {category === "marketcap"
              ? "Graduated pump.fun coins (PumpSwap) — market cap band via GeckoTerminal"
              : "Live pump.fun launches — last 30 min, SOL-quoted"}
          </h2>
          <div className="flex items-center gap-3 text-sm">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={
                  category === tab.id
                    ? "font-semibold text-black dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                }
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <WalletMultiButton />
      </div>
      {!connected && (
        <p className="text-sm text-zinc-500">
          Connect Phantom to launch clones. Users pay Solana network fees, rent and Raydium&apos;s
          pool-creation fee from their own wallet — there is no platform fee and no payment logic
          in TrendClone.
        </p>
      )}
      <PhantomHint />
      {category !== "marketcap" && snapshot?.lastError && (
        <p
          role="alert"
          className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300"
        >
          {snapshot.lastError}
        </p>
      )}
      {category === "marketcap" && graduated?.lastError && (
        <p
          role="alert"
          className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          {graduated.lastError}
        </p>
      )}
      {fetchError && (
        <p className="text-sm text-red-600 dark:text-red-400">
          failed to load: {fetchError}
        </p>
      )}
      {category === "marketcap" ? (
        graduated && (
          <GraduatedTable
            coins={graduated.coins}
            loading={graduated.refreshedAtMs === null}
            onClone={setSelected}
          />
        )
      ) : (
        snapshot && <TrendingTable coins={snapshot.coins} onClone={setSelected} />
      )}
      {selected && (
        <CloneDialog
          coin={selected}
          onClose={() => setSelected(null)}
          onLaunched={() => setMigratedKey((k) => k + 1)}
        />
      )}
      <MigratedClones refreshKey={migratedKey} />
    </section>
  );
}