"use client";

import type { TrendingCoin } from "@/lib/pumpfun/trending";
import { CoinImage } from "./CoinImage";

function solFromBaseUnits(value: string): string {
  let v: bigint;
  try {
    v = BigInt(value);
  } catch {
    return "0";
  }
  const whole = v / 1_000_000_000n;
  const frac = (v % 1_000_000_000n).toString().padStart(9, "0").slice(0, 3);
  return `${whole.toString()}.${frac}`;
}

function ageLabel(ageMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(ageMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function short(addr: string): string {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function TrendingTable({
  coins,
  onClone,
}: {
  coins: TrendingCoin[];
  onClone: (coin: TrendingCoin) => void;
}) {
  if (coins.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-zinc-500">
        No coins yet. The indexer listens for new pump.fun launches and fills within a few minutes
        of server start.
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
            <th className="px-3 py-2">SOL raised</th>
            <th className="px-3 py-2">Age</th>
            <th className="px-3 py-2">Creator</th>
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
                  {coin.isMayhemMode && (
                    <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                      mayhem
                    </span>
                  )}
                </span>
              </td>
              <td className="px-3 py-2">{coin.symbol}</td>
              <td className="px-3 py-2 tabular-nums">
                {solFromBaseUnits(coin.realQuoteReserves)}
              </td>
              <td className="px-3 py-2 tabular-nums text-zinc-500">
                {ageLabel(coin.ageMs)}
              </td>
              <td className="px-3 py-2">
                <a
                  className="text-blue-600 hover:underline dark:text-blue-400"
                  href={`https://solscan.io/account/${coin.creator}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {short(coin.creator)}
                </a>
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