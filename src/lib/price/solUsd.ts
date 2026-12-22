const COINGECKO_SIMPLE_PRICE_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";

const TTL_MS = 90_000;
const FETCH_TIMEOUT_MS = 5_000;
const RETRY_BACKOFF_MS = 60_000;

let cachedPrice: number | null = null;
let cachedAtMs = 0;
let retryAfterMs = 0;
let inFlight: Promise<number | null> | null = null;

async function fetchSolUsd(): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(COINGECKO_SIMPLE_PRICE_URL, {
      signal: controller.signal,
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { solana?: { usd?: number } };
    const price = json.solana?.usd;
    return typeof price === "number" && Number.isFinite(price) && price > 0
      ? price
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getSolUsdPrice(): Promise<number | null> {
  const now = Date.now();
  if (cachedPrice !== null && now - cachedAtMs < TTL_MS) return cachedPrice;
  if (now < retryAfterMs) return cachedPrice;
  if (!inFlight) {
    inFlight = fetchSolUsd().then((price) => {
      inFlight = null;
      if (price !== null) {
        cachedPrice = price;
        cachedAtMs = Date.now();
        retryAfterMs = 0;
        return price;
      }
      retryAfterMs = Date.now() + RETRY_BACKOFF_MS;
      return cachedPrice;
    });
  }
  return inFlight;
}