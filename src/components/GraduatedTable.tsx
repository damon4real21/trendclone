"use client";

import { MARKETCAP_TAB_MAX_USD, MARKETCAP_TAB_MIN_USD } from "@/lib/pumpfun/constants";
import type { GraduatedCoin } from "@/lib/pumpfun/graduated";
import { CoinImage } from "./CoinImage";
import { EmptyState, TableSkeleton } from "./states";

function usdLabel(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function agoLabel(agoMs: number): string {
  const s = Math.max(0, Math.floor(agoMs / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604_800) return `${Math.floor(s / 86_400)}d ago`;
  if (s < 2_592_000) return `${Math.floor(s / 604_800)}w ago`;
  if (s < 31_536_000) return `${Math.floor(s / 2_592_000)}mo ago`;
  return `${Math.floor(s / 31_536_000)}y ago`;
}

const TH =
  "px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-fog";
const cloneBtn =
  "rounded-md bg-accent px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot disabled:opacity-40";

function NewlyBadge() {
  return (
    <span className="shrink-0 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-accent">
      Newly graduated
    </span>
  );
}

export function GraduatedTable({
  coins,
  loading = false,
  onClone,
}: {
  coins: GraduatedCoin[];
  loading?: boolean;
  onClone: (coin: GraduatedCoin) => void;
}) {
  if (loading && coins.length === 0) {
    return <TableSkeleton rows={8} />;
  }
  if (coins.length === 0) {
    return (
      <EmptyState
        title="No graduated coins in band"
        body={`No coins in the ${usdLabel(MARKETCAP_TAB_MIN_USD)}–${usdLabel(MARKETCAP_TAB_MAX_USD)} market cap band right now. This tab lists pump.fun coins that completed their bonding curve (trading on PumpSwap), refreshed from GeckoTerminal every 5 minutes. The tab accumulates over ~30 min after a server start — thin right after a restart is expected. Coins that graduated long ago with almost no 24h volume can fall outside GeckoTerminal's enumerated feeds.`}
      />
    );
  }

  return (
    <>
      {/* desktop table */}
      <div className="hidden max-h-[68vh] overflow-auto rounded-xl border border-edge bg-panel md:block">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-raise/95 backdrop-blur-sm">
            <tr className="border-b border-edge">
              <th className={`${TH} text-right`}>#</th>
              <th className={TH}>Token</th>
              <th className={TH}>Symbol</th>
              <th className={`${TH} text-right`}>Market cap</th>
              <th className={`${TH} text-right`}>24h volume</th>
              <th className={`${TH} text-right`}>Graduated</th>
              <th className={`${TH} text-right`} />
            </tr>
          </thead>
          <tbody>
            {coins.map((coin, i) => (
              <tr
                key={coin.mint}
                className="group border-b border-edge/50 transition-colors last:border-b-0 hover:bg-raise/60"
              >
                <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fog">
                  {i + 1}
                </td>
                <td className="px-3 py-2.5" title={coin.mint}>
                  <span className="flex items-center gap-2.5">
                    <CoinImage image={coin.image} symbol={coin.symbol} />
                    <span className="max-w-44 truncate font-medium text-paper">
                      {coin.name || "(unnamed)"}
                    </span>
                    {coin.newlyGraduated && <NewlyBadge />}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-mono text-xs text-fog">{coin.symbol}</td>
                <td className="px-3 py-2.5 text-right font-mono text-sm tabular-nums text-paper">
                  {usdLabel(coin.marketCapUsd)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fog">
                  {coin.volume24hUsd !== null ? usdLabel(coin.volume24hUsd) : "—"}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fog">
                  {agoLabel(coin.graduatedAgoMs)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => onClone(coin)} className={cloneBtn}>
                    Clone
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* mobile cards */}
      <ul className="space-y-2.5 md:hidden">
        {coins.map((coin) => (
          <li
            key={coin.mint}
            className="rounded-xl border border-edge bg-panel p-4 transition-colors hover:border-edge2"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 items-center gap-3">
                <CoinImage image={coin.image} symbol={coin.symbol} size={40} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-paper">
                    {coin.name || "(unnamed)"}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-fog">
                    {coin.symbol} · {agoLabel(coin.graduatedAgoMs)}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm tabular-nums text-accent">
                  {usdLabel(coin.marketCapUsd)}
                </span>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-fog">
                  mcap
                </span>
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-edge/60 pt-3">
              <span className="flex items-center gap-2">
                {coin.newlyGraduated && <NewlyBadge />}
                <span className="font-mono text-[11px] tabular-nums text-fog">
                  vol {coin.volume24hUsd !== null ? usdLabel(coin.volume24hUsd) : "—"}
                </span>
              </span>
              <button type="button" onClick={() => onClone(coin)} className={cloneBtn}>
                Clone
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}