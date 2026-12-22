// "Top Market Cap" tab data source: GRADUATED pump.fun coins only, via
// GeckoTerminal's free API (no key needed; ~30 req/min limit).
//
// Why GeckoTerminal: pump.fun's own APIs are dead from this network
// (frontend-api.pump.fun / advanced-api.pump.fun -> Cloudflare 530/1016,
// verified 2026-12-21), and DexScreener has no enumerate-by-market-cap
// endpoint. GT exposes exactly what the tab needs per pool:
//   relationships.dex.data.id === "pumpswap"  -> graduated (curve coins are
//     indexed separately as dex "pump-fun" and are excluded here)
//   attributes.fdv_usd                       -> market cap (pump.fun supply
//     is fixed, so FDV == mcap; market_cap_usd is usually null)
//   attributes.pool_created_at               -> PumpSwap pool creation ==
//     graduation/migration time
//   included base_token attributes           -> mint, name, symbol, image_url
//
// Coverage note: GT has no sort-by-market-cap. Candidates come from trending +
// newest pools (every cycle) PLUS the volume-sorted pages one per cycle,
// rotating through the top 120 pools by 24h volume — the sort endpoint 429s on
// bursts, so pages accumulate in a merged cache over a ~30-min full rotation
// instead of one burst. Graduated coins inside the band with near-zero 24h
// volume can be missed; that is a GT enumeration limitation, not a bug.

import { heliusHttpUrl } from "../cluster";
import {
  MARKETCAP_TAB_MAX_USD,
  MARKETCAP_TAB_MIN_USD,
  NEWLY_GRADUATED_WINDOW_MS,
} from "./constants";

const GT_BASE = "https://api.geckoterminal.com/api/v2";
const REFRESH_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const RETRY_BACKOFF_MS = 60_000;
const MAX_ROWS = 100;
const NEW_POOLS_PAGES = 3;
const VOLUME_PAGES = 6;
// Merged-cache entries not seen for this long are evicted. Must exceed the
// full volume-page rotation period (VOLUME_PAGES * REFRESH_MS = 30 min) so
// a coin survives until its page comes around again.
const STALE_MS = 40 * 60 * 1000;
const PUMPSWAP_DEX_ID = "pumpswap";
const CLONE_URI_MAX_LEN = 200;

export interface GraduatedCoin {
  mint: string;
  poolId: string;
  name: string;
  symbol: string;
  image: string | null;
  // Metadata URI written into the clone: the coin's ORIGINAL on-chain
  // metadata json_uri (Helius DAS content.json_uri — the canonical JSON the
  // original coin uses on pump.fun, so wallets/explorers resolve the logo
  // for the clone exactly like they do for the source). Falls back to the GT
  // CDN image URL (direct image) when DAS has no json_uri, else "".
  uri: string;
  priceUsd: number | null;
  marketCapUsd: number;
  volume24hUsd: number | null;
  graduatedAtMs: number;
  graduatedAgoMs: number;
  newlyGraduated: boolean;
}

export interface GraduatedSnapshot {
  coins: GraduatedCoin[];
  refreshedAtMs: number | null;
  lastError: string | null;
}

interface CachedCoin {
  mint: string;
  poolId: string;
  name: string;
  symbol: string;
  image: string | null;
  uri: string;
  priceUsd: number | null;
  marketCapUsd: number;
  volume24hUsd: number | null;
  graduatedAtMs: number;
}

interface MergedCoin extends CachedCoin {
  lastSeenMs: number;
}

interface GraduatedGlobals {
  coins: CachedCoin[] | null;
  // Persisted across cycles: mint -> latest known coin data + when we last
  // saw it in any GT feed. Volume-sorted pages rotate one per cycle, so
  // established coins accumulate here over ~30 min instead of being fetched
  // in a rate-limit-triggering burst.
  coinMap: Map<string, MergedCoin>;
  // Next volume-sorted page to fetch (1-based; advances only on success).
  nextVolumePage: number;
  // mint -> original on-chain metadata json_uri (Helius DAS content.json_uri).
  // null = DAS resolved the asset but it has no usable json_uri (GT-image
  // fallback stays); absent = not resolved yet (retry next cycle). Graduated
  // coins' metadata is immutable, so this cache never needs invalidation.
  uriCache: Map<string, string | null>;
  refreshedAtMs: number;
  inFlight: Promise<void> | null;
  lastError: string | null;
  retryAfterMs: number;
}

const globalRef = globalThis as unknown as { __trendcloneGraduated?: GraduatedGlobals };

function state(): GraduatedGlobals {
  if (!globalRef.__trendcloneGraduated) {
    globalRef.__trendcloneGraduated = {
      coins: null,
      coinMap: new Map(),
      nextVolumePage: 1,
      uriCache: new Map(),
      refreshedAtMs: 0,
      inFlight: null,
      lastError: null,
      retryAfterMs: 0,
    };
  } else {
    // Hot reload carried over state from an older module shape.
    const g = globalRef.__trendcloneGraduated;
    if (!g.uriCache) g.uriCache = new Map();
    if (!g.coinMap) g.coinMap = new Map();
    if (typeof g.nextVolumePage !== "number") g.nextVolumePage = 1;
  }
  return globalRef.__trendcloneGraduated;
}

interface GtTokenAttrs {
  address?: unknown;
  name?: unknown;
  symbol?: unknown;
  image_url?: unknown;
}

interface GtPool {
  attributes?: Record<string, unknown>;
  relationships?: Record<string, unknown>;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

// Feeds that never rate-limit (verified 2026-12-21): fetched every cycle.
function quickPaths(): string[] {
  const paths: string[] = ["/networks/solana/trending_pools?include=base_token"];
  for (let p = 1; p <= NEW_POOLS_PAGES; p += 1) {
    paths.push(`/networks/solana/new_pools?page=${p}&include=base_token`);
  }
  return paths;
}

// The volume-sorted endpoint 429s on bursts (even serialized at 2.5s gaps,
// pages 2+ were rejected) — fetched ONE page per cycle, rotating.
function volumePath(page: number): string {
  return `/networks/solana/pools?sort=h24_volume_usd_desc&order=desc&page=${page}&include=base_token`;
}

async function fetchFeed(path: string): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${GT_BASE}${path}`, {
      signal: ctrl.signal,
      headers: { accept: "application/json" },
    });
    if (res.status === 429) {
      console.warn(`[graduated] GeckoTerminal 429 on ${path}`);
      state().retryAfterMs = Date.now() + RETRY_BACKOFF_MS;
      return null;
    }
    if (!res.ok) {
      console.warn(`[graduated] GeckoTerminal HTTP ${res.status} on ${path}`);
      return null;
    }
    return (await res.json()) as unknown;
  } catch (err) {
    console.warn(
      `[graduated] GeckoTerminal fetch failed on ${path}: ${err instanceof Error ? err.message : String(err)}`
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function collectCoins(responses: (unknown | null)[]): CachedCoin[] {
  const byMint = new Map<string, CachedCoin>();
  for (const body of responses) {
    if (!body || typeof body !== "object") continue;
    const data = (body as { data?: unknown }).data;
    const included = (body as { included?: unknown }).included;
    if (!Array.isArray(data)) continue;
    const tokens = new Map<string, GtTokenAttrs>();
    if (Array.isArray(included)) {
      for (const item of included as { type?: unknown; id?: unknown; attributes?: unknown }[]) {
        if (item?.type === "token" && typeof item.id === "string") {
          tokens.set(item.id, (item.attributes ?? {}) as GtTokenAttrs);
        }
      }
    }
    for (const pool of data as GtPool[]) {
      const attrs = pool.attributes ?? {};
      const rels = pool.relationships ?? {};
      const dex = (rels.dex as { data?: { id?: unknown } } | undefined)?.data;
      if (dex?.id !== PUMPSWAP_DEX_ID) continue;
      const baseRel = (rels.base_token as { data?: { id?: unknown } } | undefined)?.data;
      const quoteRel = (rels.quote_token as { data?: { id?: unknown } } | undefined)?.data;
      if (typeof baseRel?.id !== "string" || !baseRel.id.startsWith("solana_")) continue;
      const mint = baseRel.id.slice("solana_".length);
      if (mint === "" || (typeof quoteRel?.id === "string" && quoteRel.id === baseRel.id)) continue;
      const fdv = asNumber(attrs.fdv_usd) ?? asNumber(attrs.market_cap_usd);
      if (fdv === null || fdv < MARKETCAP_TAB_MIN_USD || fdv > MARKETCAP_TAB_MAX_USD) continue;
      const token = tokens.get(baseRel.id);
      const name = asString(token?.name) ?? asString(attrs.name)?.split(" / ")[0] ?? "";
      const symbol = asString(token?.symbol) ?? "";
      const image = asString(token?.image_url);
      const createdAtMs = Date.parse(asString(attrs.pool_created_at) ?? "");
      if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) continue;
      const poolId = asString(attrs.address) ?? "";
      const coin: CachedCoin = {
        mint,
        poolId,
        name,
        symbol,
        image,
        uri: image !== null && image.length <= CLONE_URI_MAX_LEN ? image : "",
        priceUsd: asNumber(attrs.base_token_price_usd),
        marketCapUsd: fdv,
        volume24hUsd: asNumber(
          (attrs.volume_usd as { h24?: unknown } | undefined)?.h24
        ),
        graduatedAtMs: createdAtMs,
      };
      const existing = byMint.get(mint);
      if (!existing || coin.marketCapUsd > existing.marketCapUsd) byMint.set(mint, coin);
    }
  }
  // Sorting/capping happens in refresh() AFTER the merge, not here.
  return [...byMint.values()];
}

// Resolve each coin's ORIGINAL metadata json_uri via Helius DAS
// (content.json_uri — one batched call for all unresolved mints). The clone
// reuses that exact uri, so wallets/explorers resolve the clone's logo the
// same way they resolve the source coin's. When DAS has no json_uri (or is
// unreachable) the GT/CDN image URL set by collectCoins stays as the uri —
// a direct-image metadata uri, which wallets also render.
async function enrichUris(coins: CachedCoin[]): Promise<void> {
  const s = state();
  const missing = coins.filter((c) => !s.uriCache.has(c.mint));
  if (missing.length > 0) {
    try {
      const res = await fetch(heliusHttpUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getAssetBatch",
          params: { ids: missing.map((c) => c.mint) },
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          result?: { id?: unknown; content?: { json_uri?: unknown } }[];
        };
        for (const asset of json.result ?? []) {
          if (typeof asset?.id !== "string") continue;
          const ju = asset.content?.json_uri;
          s.uriCache.set(
            asset.id,
            typeof ju === "string" && ju !== "" && ju.length <= CLONE_URI_MAX_LEN ? ju : null
          );
        }
      }
    } catch {
      // DAS unreachable: GT-image fallbacks remain for this cycle.
    }
  }
  for (const c of coins) {
    const cached = s.uriCache.get(c.mint);
    if (cached) c.uri = cached;
  }
}

async function refresh(): Promise<void> {
  const s = state();
  const now = Date.now();
  const quick = quickPaths();
  const quickResponses = await Promise.all(quick.map((p) => fetchFeed(p)));
  const quickOk = quickResponses.filter((r) => r !== null).length;
  // Every quick feed failed (network blip): keep the merged cache untouched.
  if (quickOk === 0) return;

  const volumeBody = await fetchFeed(volumePath(s.nextVolumePage));
  if (volumeBody !== null) {
    s.nextVolumePage = (s.nextVolumePage % VOLUME_PAGES) + 1;
  }

  for (const coin of collectCoins([...quickResponses, volumeBody])) {
    s.coinMap.set(coin.mint, { ...coin, lastSeenMs: now });
  }
  for (const [mint, entry] of s.coinMap) {
    if (now - entry.lastSeenMs > STALE_MS) s.coinMap.delete(mint);
  }
  s.coins = [...s.coinMap.values()]
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
    .slice(0, MAX_ROWS);
  s.refreshedAtMs = now;

  const failures = quick.length - quickOk + (volumeBody !== null ? 0 : 1);
  s.lastError =
    failures > 0
      ? "GeckoTerminal rate-limited or failed some feeds; showing the latest data it returned."
      : null;
  await enrichUris(s.coins);
}

// Stale-while-revalidate: never block a request on the GT refresh — serve the
// cache immediately and refresh in the background. refreshedAtMs === null
// means "never populated yet" (the UI shows a loading state, not "empty").
export async function getGraduatedSnapshot(): Promise<GraduatedSnapshot> {
  const s = state();
  const now = Date.now();
  const fresh = s.coins !== null && now - s.refreshedAtMs < REFRESH_MS;
  if (!fresh && !s.inFlight && now >= s.retryAfterMs) {
    s.inFlight = refresh()
      .catch(() => undefined)
      .finally(() => {
        s.inFlight = null;
      });
  }
  const coins = (s.coins ?? []).map((c) => {
    const graduatedAgoMs = Math.max(0, now - c.graduatedAtMs);
    return {
      ...c,
      graduatedAgoMs,
      newlyGraduated: graduatedAgoMs < NEWLY_GRADUATED_WINDOW_MS,
    };
  });
  return {
    coins,
    refreshedAtMs: s.refreshedAtMs || null,
    lastError: s.lastError,
  };
}