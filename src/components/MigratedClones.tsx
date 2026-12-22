"use client";

import { useEffect, useState } from "react";
import type { CloneRecord } from "@/lib/userdata";
import {
  axiomUrl,
  dexscreenerUrl,
  photonUrl,
  raydiumSwapUrl,
  solscanAccountUrl,
  solscanTokenUrl,
} from "@/lib/links";
import { LiquidityDialog } from "./LiquidityDialog";

function ageLabel(ageMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(ageMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${totalSeconds % 60}s`;
  return `${totalSeconds}s`;
}

function short(addr: string): string {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

const linkClass = "text-blue-600 hover:underline dark:text-blue-400";

export function MigratedClones({ refreshKey }: { refreshKey: number }) {
  const [records, setRecords] = useState<CloneRecord[] | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState<CloneRecord | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch("/api/user-data", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { records: CloneRecord[] };
        if (stopped) return;
        setRecords(json.records);
        setNowMs(Date.now());
        setError(null);
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [refreshKey]);

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">
        Migrated clones — live on Raydium CPMM, no bonding curve
      </h2>
      {error && <p className="text-sm text-red-600 dark:text-red-400">failed to load clones: {error}</p>}
      {records !== null && records.length === 0 && (
        <p className="py-6 text-center text-sm text-zinc-500">
          No migrated clones yet. Every clone lands directly on a Raydium CPMM pool — born
          migrated, tradable immediately. 90% of supply is pooled, your wallet keeps 10%.
        </p>
      )}
      {records !== null && records.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs uppercase text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Symbol</th>
                <th className="px-3 py-2">Mint</th>
                <th className="px-3 py-2">CPMM pool</th>
                <th className="px-3 py-2">Creator</th>
                <th className="px-3 py-2">Age</th>
                <th className="px-3 py-2">Track</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={`${r.mint}-${r.poolId}`} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="max-w-36 truncate px-3 py-2 font-medium" title={r.mint}>
                    {r.name || "(unnamed)"}
                  </td>
                  <td className="px-3 py-2">{r.symbol}</td>
                  <td className="px-3 py-2">
                    <a
                      className={linkClass}
                      href={solscanTokenUrl(r.mint)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {short(r.mint)}
                    </a>
                  </td>
                  <td className="px-3 py-2">
                    <a
                      className={linkClass}
                      href={solscanAccountUrl(r.poolId)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {short(r.poolId)}
                    </a>
                  </td>
                  <td className="px-3 py-2">
                    <a
                      className={linkClass}
                      href={solscanAccountUrl(r.wallet)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {short(r.wallet)}
                    </a>
                  </td>
                  <td className="px-3 py-2 tabular-nums text-zinc-500">
                    {nowMs !== null ? ageLabel(nowMs - new Date(r.creationDate).getTime()) : "…"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">
                    <a className={linkClass} href={dexscreenerUrl(r.poolId)} target="_blank" rel="noopener noreferrer">
                      DexScreener
                    </a>{" "}
                    ·{" "}
                    <a className={linkClass} href={axiomUrl(r.mint)} target="_blank" rel="noopener noreferrer">
                      Axiom
                    </a>{" "}
                    ·{" "}
                    <a className={linkClass} href={photonUrl(r.mint)} target="_blank" rel="noopener noreferrer">
                      Photon
                    </a>{" "}
                    ·{" "}
                    <a className={linkClass} href={raydiumSwapUrl(r.mint)} target="_blank" rel="noopener noreferrer">
                      Raydium
                    </a>
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setManaging(r)}
                      className="rounded bg-black px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-300"
                    >
                      Manage liquidity
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {managing && <LiquidityDialog record={managing} onClose={() => setManaging(null)} />}
    </section>
  );
}