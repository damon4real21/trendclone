"use client";

import { MARKETCAP_TAB_MAX_USD, MARKETCAP_TAB_MIN_USD } from "@/lib/pumpfun/constants";
import type { GraduatedCoin } from "@/lib/pumpfun/graduated";
import { CoinImage } from "./CoinImage";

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

export function GraduatedTable({
  coins,
  loading = false,
  onClone,
}: {
  coins: GraduatedCoin[];
  loading?: boolean;
  onClone: (coin: GraduatedCoin) => void;
}) {
  if (coins.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-zinc-500">
        {loading
          ? "Loading graduated coins from GeckoTerminal…"
          : `No graduated coins in the ${usdLabel(MARKETCAP_TAB_MIN_USD)}–${usdLabel(MARKETCAP_TAB_MAX_USD)} market cap band right now. This tab lists pump.fun coins that completed their bonding curve (trading on PumpSwap), refreshed from GeckoTerminal every 5 minutes. Coins that graduated long ago and now have almost no 24h volume can fall outside GeckoTerminal's enumerated feeds.`}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs uppercase text-zinc-500 dark:bg-zinc-900">
          <tr>
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Symbol</th>
            <th className="px-3 py-2">Market cap (USD)</th>
            <th className="px-3 py-2">24h volume</th>
            <th className="px-3 py-2">Graduated</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {coins.map((coin, i) => (
            <tr
              key={coin.mint}
              className="border-t border-zinc-100 dark:border-zinc-800"
            >
              <td className="px-3 py-2 text-zinc-400">{i + 1}</td>
              <td className="px-3 py-2" title={coin.mint}>
                <span className="flex items-center gap-2">
                  <CoinImage image={coin.image} symbol={coin.symbol} />
                  <span className="max-w-40 truncate font-medium">{coin.name || "(unnamed)"}</span>
                  {coin.newlyGraduated && (
                    <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                      NEWLY GRADUATED
                    </span>
                  )}
                </span>
              </td>
              <td className="px-3 py-2">{coin.symbol}</td>
              <td className="px-3 py-2 tabular-nums">{usdLabel(coin.marketCapUsd)}</td>
              <td className="px-3 py-2 tabular-nums text-zinc-500">
                {coin.volume24hUsd !== null ? usdLabel(coin.volume24hUsd) : "—"}
              </td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-zinc-500">
                {agoLabel(coin.graduatedAgoMs)}
              </td>
              <td className="px-3 py-2">
                <button
                  type="button"
                  onClick={() => onClone(coin)}
                  className="rounded bg-black px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-300"
                >
                  Clone
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}