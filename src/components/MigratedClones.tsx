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
import { CopyAddress } from "./CopyAddress";
import { LiquidityDialog } from "./LiquidityDialog";
import { ErrorBanner } from "./states";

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

const TH =
  "px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-fog";
const linkClass = "text-accent underline-offset-2 hover:underline";

export function MigratedClones({ refreshKey }: { refreshKey: number }) {
  const [records, setRecords] = useState<CloneRecord[] | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState<CloneRecord | null>(null);
  const [manualKey, setManualKey] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      setBusy(true);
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
      } finally {
        if (!stopped) setBusy(false);
      }
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [refreshKey, manualKey]);

  return (
    <section className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-mono text-xs font-bold uppercase tracking-[0.16em] text-paper">
          <span className="h-px w-6 bg-accent" aria-hidden />
          Migrated clones
          <span className="font-sans text-[11px] font-normal normal-case tracking-normal text-fog">
            live on Raydium CPMM — no bonding curve
          </span>
        </h2>
        <span className="flex items-center gap-2.5">
          {nowMs !== null && (
            <span className="font-mono text-[10px] tabular-nums text-fog">
              updated {new Date(nowMs).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => setManualKey((k) => k + 1)}
            disabled={busy}
            className="rounded-md border border-edge2 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-paper transition hover:border-accent-dim hover:text-accent disabled:opacity-40"
          >
            {busy ? "Refreshing…" : "Refresh"}
          </button>
        </span>
      </div>
      {error && <ErrorBanner message={`failed to load clones: ${error}`} />}
      {records !== null && records.length === 0 && (
        <div className="rounded-xl border border-dashed border-edge2 bg-panel/60 px-6 py-10 text-center">
          <p className="text-sm leading-relaxed text-fog">
            No migrated clones yet. Every clone lands directly on a Raydium CPMM pool — born
            migrated, tradable immediately. 90% of supply is pooled, your wallet keeps 10%.
          </p>
        </div>
      )}
      {records !== null && records.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-edge bg-panel">
          <table className="w-full text-left text-sm">
            <thead className="bg-raise/60">
              <tr className="border-b border-edge">
                <th className={TH}>Name</th>
                <th className={TH}>Symbol</th>
                <th className={TH}>Mint</th>
                <th className={TH}>CPMM pool</th>
                <th className={TH}>Creator</th>
                <th className={`${TH} text-right`}>Age</th>
                <th className={TH}>Track</th>
                <th className={`${TH} text-right`} />
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr
                  key={`${r.mint}-${r.poolId}`}
                  className="border-b border-edge/50 transition-colors last:border-b-0 hover:bg-raise/60"
                >
                  <td className="max-w-36 truncate px-3 py-2.5 font-medium text-paper" title={r.mint}>
                    {r.name || "(unnamed)"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-fog">{r.symbol}</td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1.5">
                      <a
                        className={`${linkClass} font-mono text-xs`}
                        href={solscanTokenUrl(r.mint)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {short(r.mint)}
                      </a>
                      <CopyAddress value={r.mint} className="text-fog transition-colors hover:text-accent" />
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1.5">
                      <a
                        className={`${linkClass} font-mono text-xs`}
                        href={solscanAccountUrl(r.poolId)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {short(r.poolId)}
                      </a>
                      <CopyAddress value={r.poolId} className="text-fog transition-colors hover:text-accent" />
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <CopyAddress
                      value={r.wallet}
                      className="font-mono text-xs text-fog transition-colors hover:text-accent"
                    >
                      {short(r.wallet)}
                    </CopyAddress>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fog">
                    {nowMs !== null ? ageLabel(nowMs - new Date(r.creationDate).getTime()) : "…"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px]">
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
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setManaging(r)}
                      className="rounded-md border border-edge2 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-paper transition hover:border-accent-dim hover:text-accent"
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