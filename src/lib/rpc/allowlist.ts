export const RPC_METHOD_ALLOWLIST: ReadonlySet<string> = new Set([
  "getHealth",
  "getVersion",
  "getSlot",
  "getBlockHeight",
  "getEpochInfo",
  "getBalance",
  "getAccountInfo",
  "getMultipleAccounts",
  "getSignatureStatuses",
  "getMinimumBalanceForRentExemption",
]);

const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQUESTS = 120;

const buckets = new Map<string, { count: number; windowStart: number }>();

export function rateLimitOk(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart > RATE_WINDOW_MS) {
    buckets.set(key, { count: 1, windowStart: now });
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) {
        if (now - v.windowStart > RATE_WINDOW_MS) buckets.delete(k);
      }
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= RATE_MAX_REQUESTS;
}