import { Connection, PublicKey } from "@solana/web3.js";
import { heliusHttpUrl, heliusWsUrl } from "../cluster";
import { getServerConnection } from "../helius";
import { getSolUsdPrice } from "../price/solUsd";
import { PUMP_PROGRAM_ID, SOL_QUOTE_MINTS } from "./constants";
import { decodeBondingCurve, parseCreateEventLog } from "./decode";
import { resolveCoinImage } from "./image";

export interface TrendingCoin {
  mint: string;
  bondingCurve: string;
  creator: string;
  name: string;
  symbol: string;
  uri: string;
  image: string | null;
  tokenProgram: string;
  isMayhemMode: boolean;
  receivedAtMs: number;
  ageMs: number;
  createdAtMs: number;
  marketCapSol: number;
  marketCapUsd: number | null;
  realQuoteReserves: string;
  complete: boolean;
}

export interface TrendingSnapshot {
  coins: TrendingCoin[];
  trackedCount: number;
  startedAtMs: number | null;
  lastError: string | null;
}

// The "Top Market Cap" tab is served separately by graduated.ts (graduated
// PumpSwap coins via GeckoTerminal) since 2026-12-21 — this feed is
// bonding-curve coins only.
export type TrendingCategory = "trending" | "new";

interface TrackedCoin {
  mint: string;
  curveKey: PublicKey;
  creator: string;
  name: string;
  symbol: string;
  uri: string;
  image: string | null;
  imageAttempts: number;
  tokenProgram: string;
  isMayhemMode: boolean;
  receivedAtMs: number;
  createdAtMs: number;
  virtualTokenReserves: bigint;
  virtualQuoteReserves: bigint;
  tokenTotalSupply: bigint;
  realQuoteReserves: bigint;
  complete: boolean;
}

interface TrendingGlobals {
  started: boolean;
  startedAtMs: number | null;
  tracked: Map<string, TrackedCoin>;
  timer: NodeJS.Timeout | null;
  lastError: string | null;
}

const WINDOW_MS = 30 * 60 * 1000;
const MAX_TRACKED = 400;
const REFRESH_MS = 12_000;
const COMMITMENT = "confirmed" as const;

const globalRef = globalThis as unknown as { __trendcloneTrending?: TrendingGlobals };

function state(): TrendingGlobals {
  if (!globalRef.__trendcloneTrending) {
    globalRef.__trendcloneTrending = {
      started: false,
      startedAtMs: null,
      tracked: new Map(),
      timer: null,
      lastError: null,
    };
  }
  return globalRef.__trendcloneTrending;
}

// CreateEvent.timestamp has been observed in both ms and s epochs depending on
// program version; normalize to ms. Returns 0 when unusable.
function normalizeEventTimestampMs(ts: bigint): number {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 1e12 ? n * 1000 : n;
}

// Market cap in SOL = spot price (virtual quote / virtual token reserves,
// decimal-adjusted) × total supply. Defensive against missing fields on coins
// tracked before a hot reload (they sort last until the next reserve refresh).
function marketCapSolOf(c: {
  virtualQuoteReserves?: bigint;
  virtualTokenReserves?: bigint;
  tokenTotalSupply?: bigint;
}): number {
  const vq = c.virtualQuoteReserves ?? 0n;
  const vt = c.virtualTokenReserves ?? 0n;
  const supply = c.tokenTotalSupply ?? 0n;
  if (vt === 0n || supply === 0n) return 0;
  const priceSolPerToken = Number(vq) / 1e9 / (Number(vt) / 1e6);
  return priceSolPerToken * (Number(supply) / 1e6);
}

function evictOldest(s: TrendingGlobals): void {
  const sorted = [...s.tracked.values()].sort((a, b) => a.receivedAtMs - b.receivedAtMs);
  const keep = Math.floor(MAX_TRACKED * 0.8);
  const removeCount = s.tracked.size - keep;
  for (let i = 0; i < removeCount && i < sorted.length; i += 1) {
    s.tracked.delete(sorted[i].mint);
  }
}

// Logo resolution: fire-and-forget per tracked coin, bounded concurrency.
// A coin gets at most IMAGE_MAX_ATTEMPTS fetches (transient gateway/network
// blips are retried by the lazy pass in getTrendingSnapshot); unresolved
// coins simply render the letter-avatar fallback client-side.
const IMAGE_CONCURRENCY = 4;
const IMAGE_MAX_ATTEMPTS = 2;

interface ImageJob {
  mint: string;
  uri: string;
}

const imageQueue: ImageJob[] = [];
const imageInFlight = new Set<string>();
let imageRunning = 0;

async function runImageJob(job: ImageJob): Promise<void> {
  try {
    const image = await resolveCoinImage(job.uri);
    const coin = state().tracked.get(job.mint);
    if (coin) {
      coin.image = image;
      coin.imageAttempts += 1;
    }
  } catch {
    // resolveCoinImage is total (returns null on every failure path);
    // this catch only guards against unexpected throws.
  } finally {
    imageRunning -= 1;
    imageInFlight.delete(job.mint);
    drainImageQueue();
  }
}

function drainImageQueue(): void {
  while (imageRunning < IMAGE_CONCURRENCY && imageQueue.length > 0) {
    const job = imageQueue.shift();
    if (!job) break;
    imageRunning += 1;
    imageInFlight.add(job.mint);
    void runImageJob(job);
  }
}

function queueImageResolve(mint: string, uri: string): void {
  const coin = state().tracked.get(mint);
  // Loose checks so coins tracked before a hot reload (fields undefined)
  // still get queued by the lazy pass below.
  if (!coin || coin.image != null) return;
  if (coin.imageAttempts >= IMAGE_MAX_ATTEMPTS) return;
  if (imageInFlight.has(mint)) return;
  imageQueue.push({ mint, uri });
  drainImageQueue();
}

async function refreshReserves(): Promise<void> {
  const s = state();
  const now = Date.now();
  const entries = [...s.tracked.values()].filter((c) => now - c.receivedAtMs < WINDOW_MS);
  if (entries.length === 0) return;
  try {
    const resp = await getServerConnection().getMultipleAccountsInfo(
      entries.map((e) => e.curveKey),
      COMMITMENT
    );
    entries.forEach((entry, i) => {
      const acc = resp[i];
      if (!acc) {
        entry.complete = true;
        return;
      }
      const st = decodeBondingCurve(Buffer.from(acc.data));
      if (!st) return;
      entry.realQuoteReserves = st.realQuoteReserves;
      entry.virtualTokenReserves = st.virtualTokenReserves;
      entry.virtualQuoteReserves = st.virtualQuoteReserves;
      entry.tokenTotalSupply = st.tokenTotalSupply;
      entry.complete =
        entry.complete || st.complete || st.realTokenReserves === 0n;
    });
    s.lastError = null;
  } catch (err) {
    s.lastError = err instanceof Error ? err.message : String(err);
  }
}

async function probeHeliusKey(): Promise<void> {
  const s = state();
  try {
    await getServerConnection().getVersion();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    s.lastError = /401|unauthorized/i.test(msg)
      ? "Helius API key rejected (401 Unauthorized). Replace HELIUS_API_KEY in C:\\opencode\\.env.local and restart the dev server."
      : `Helius probe failed: ${msg}`;
  }
}

export async function ensureTrendingStarted(): Promise<void> {
  const s = state();
  if (s.started) return;
  try {
    const conn = new Connection(heliusHttpUrl(), {
      commitment: COMMITMENT,
      wsEndpoint: heliusWsUrl(),
    });
    await conn.onLogs(
      new PublicKey(PUMP_PROGRAM_ID),
      (logs) => {
        try {
          for (const log of logs.logs) {
            const ev = parseCreateEventLog(log);
            if (!ev) continue;
            if (!SOL_QUOTE_MINTS.has(ev.quoteMint.toBase58())) continue;
            if (ev.isMayhemMode) continue;
            const mint = ev.mint.toBase58();
            if (s.tracked.has(mint)) continue;
            const receivedAtMs = Date.now();
            s.tracked.set(mint, {
              mint,
              curveKey: ev.bondingCurve,
              creator: ev.creator.toBase58(),
              name: ev.name,
              symbol: ev.symbol,
              uri: ev.uri,
              image: null,
              imageAttempts: 0,
              tokenProgram: ev.tokenProgram.toBase58(),
              isMayhemMode: ev.isMayhemMode,
              receivedAtMs,
              createdAtMs: normalizeEventTimestampMs(ev.timestamp) || receivedAtMs,
              virtualTokenReserves: ev.virtualTokenReserves,
              virtualQuoteReserves: ev.virtualSolReserves,
              tokenTotalSupply: ev.tokenTotalSupply,
              realQuoteReserves: 0n,
              complete: false,
            });
            queueImageResolve(mint, ev.uri);
            if (s.tracked.size > MAX_TRACKED) evictOldest(s);
          }
          s.lastError = null;
        } catch (err) {
          s.lastError = err instanceof Error ? err.message : String(err);
        }
      },
      COMMITMENT
    );
    s.timer = setInterval(() => {
      void refreshReserves();
    }, REFRESH_MS);
    s.timer.unref();
    s.started = true;
    s.startedAtMs = Date.now();
    void probeHeliusKey();
  } catch (err) {
    s.lastError = err instanceof Error ? err.message : String(err);
  }
}

export async function getTrendingSnapshot(
  category: TrendingCategory = "trending"
): Promise<TrendingSnapshot> {
  const s = state();
  const now = Date.now();
  const solUsd = await getSolUsdPrice();
  const windowed = [...s.tracked.values()]
    .filter((c) => now - c.receivedAtMs < WINDOW_MS && !c.complete)
    .sort((a, b) => {
      if (category === "new") return b.receivedAtMs - a.receivedAtMs;
      if (a.realQuoteReserves === b.realQuoteReserves) return b.receivedAtMs - a.receivedAtMs;
      return a.realQuoteReserves > b.realQuoteReserves ? -1 : 1;
    });
  for (const c of windowed) queueImageResolve(c.mint, c.uri);
  const coins: TrendingCoin[] = windowed.map((c) => {
    const mcSol = marketCapSolOf(c);
    return {
      mint: c.mint,
      bondingCurve: c.curveKey.toBase58(),
      creator: c.creator,
      name: c.name,
      symbol: c.symbol,
      uri: c.uri,
      image: c.image ?? null,
      tokenProgram: c.tokenProgram,
      isMayhemMode: c.isMayhemMode,
      receivedAtMs: c.receivedAtMs,
      ageMs: now - c.receivedAtMs,
      createdAtMs: c.createdAtMs ?? c.receivedAtMs,
      marketCapSol: mcSol,
      marketCapUsd: solUsd !== null ? mcSol * solUsd : null,
      realQuoteReserves: c.realQuoteReserves.toString(),
      complete: c.complete,
    };
  });
  return {
    coins,
    trackedCount: s.tracked.size,
    startedAtMs: s.startedAtMs,
    lastError: s.lastError,
  };
}