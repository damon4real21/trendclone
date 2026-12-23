"use client";

import type { TrendingCoin } from "@/lib/pumpfun/trending";
import { solscanAccountUrl } from "@/lib/links";
import { CopyAddress } from "./CopyAddress";
import { CoinImage } from "./CoinImage";
import { EmptyState } from "./states";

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

const TH =
  "px-3 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-fog";
const cloneBtn =
  "rounded-md bg-accent px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot disabled:opacity-40";

function MayhemBadge() {
  return (
    <span className="shrink-0 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-warn">
      mayhem
    </span>
  );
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
      <EmptyState
        title="No coins yet"
        body="The indexer listens for new pump.fun launches and fills within a few minutes of server start."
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
              <th className={`${TH} text-right`}>SOL raised</th>
              <th className={`${TH} text-right`}>Age</th>
              <th className={TH}>Creator</th>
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
                    {coin.isMayhemMode && <MayhemBadge />}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-mono text-xs text-fog">{coin.symbol}</td>
                <td className="px-3 py-2.5 text-right font-mono text-sm tabular-nums text-paper">
                  {solFromBaseUnits(coin.realQuoteReserves)}
                  <span className="ml-1 text-[10px] text-fog">SOL</span>
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fog">
                  {ageLabel(coin.ageMs)}
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2">
                    <CopyAddress
                      value={coin.creator}
                      className="font-mono text-xs text-fog transition-colors hover:text-accent"
                    >
                      {short(coin.creator)}
                    </CopyAddress>
                    <a
                      className="text-fog transition-colors hover:text-accent"
                      href={solscanAccountUrl(coin.creator)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="View creator on Solscan"
                      aria-label="View creator on Solscan"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M7 17 17 7M7 7h10v10" />
                      </svg>
                    </a>
                  </span>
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
                    {coin.symbol} · {ageLabel(coin.ageMs)}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm tabular-nums text-accent">
                  {solFromBaseUnits(coin.realQuoteReserves)}
                </span>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-fog">
                  SOL raised
                </span>
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-edge/60 pt-3">
              <span className="flex items-center gap-2">
                {coin.isMayhemMode && <MayhemBadge />}
                <CopyAddress
                  value={coin.creator}
                  className="font-mono text-[11px] text-fog transition-colors hover:text-accent"
                >
                  {short(coin.creator)}
                </CopyAddress>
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