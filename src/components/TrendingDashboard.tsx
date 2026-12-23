"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import type { GraduatedCoin, GraduatedSnapshot } from "@/lib/pumpfun/graduated";
import type { TrendingCategory, TrendingCoin, TrendingSnapshot } from "@/lib/pumpfun/trending";
import { classifyCloneError } from "@/lib/client/errors";
import { CloneDialog } from "./CloneDialog";
import { GraduatedTable } from "./GraduatedTable";
import { MigratedClones } from "./MigratedClones";
import { PhantomHint } from "./PhantomHint";
import { ErrorBanner, TableSkeleton } from "./states";
import { TrendingTable } from "./TrendingTable";

const POLL_MS = 15_000;

type TabId = TrendingCategory | "marketcap";

const TABS: { id: TabId; label: string; hint: string }[] = [
  {
    id: "trending",
    label: "Trending",
    hint: "Live pump.fun launches — last 30 min, SOL-quoted",
  },
  {
    id: "new",
    label: "New",
    hint: "Freshest pump.fun launches — last 30 min, SOL-quoted",
  },
  {
    id: "marketcap",
    label: "Top Market Cap",
    hint: "Graduated pump.fun coins (PumpSwap) — market cap band via GeckoTerminal",
  },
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
      setFetchError(classifyCloneError(err));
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

  const activeTab = TABS.find((t) => t.id === category) ?? TABS[0];
  const loading =
    category === "marketcap" ? graduated === null : snapshot === null;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Coin feeds"
          className="inline-flex rounded-lg border border-edge bg-panel p-1"
        >
          {TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setCategory(tab.id)}
                className={
                  active
                    ? "rounded-md bg-accent px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink shadow-[0_0_18px_-4px_rgb(201_250_75/0.55)]"
                    : "rounded-md px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] text-fog transition-colors hover:bg-raise hover:text-paper"
                }
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
        <p className="flex items-center gap-2 text-xs text-fog">
          <span className="relative flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          {activeTab.hint}
        </p>
      </div>

      {!connected && (
        <div className="rounded-lg border border-edge bg-panel px-4 py-3 text-sm leading-relaxed text-fog">
          <span className="font-medium text-paper">Wallet not connected.</span> Connect Phantom
          (top right) to launch clones. You pay Solana network fees, rent and Raydium&apos;s
          pool-creation fee from your own wallet — there is no platform fee and no payment logic
          in TrendClone.
        </div>
      )}

      <PhantomHint />

      {category !== "marketcap" && snapshot?.lastError && (
        <ErrorBanner tone="warn" message={snapshot.lastError} />
      )}
      {category === "marketcap" && graduated?.lastError && (
        <ErrorBanner tone="warn" message={graduated.lastError} />
      )}
      {fetchError && <ErrorBanner message={fetchError} />}

      {loading ? (
        <TableSkeleton rows={8} />
      ) : category === "marketcap" ? (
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