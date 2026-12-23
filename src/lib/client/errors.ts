// Client-side error classification for clone/liquidity flows: the UI must say
// NETWORK when the RPC/API is unreachable and INSUFFICIENT FUNDS when the
// wallet balance is the blocker (user request 2026-12-23 after a raw
// {"error":"fetch failed"} surfaced with no context). Pure string mapping —
// no transaction logic.
const FUNDS_RE =
  /insufficient|don't have enough|do not have enough|not enough|exceeds|lamports|balance/i;

const NETWORK_RE =
  /fetch failed|failed to fetch|load failed|enotfound|econnrefused|etimedout|eaddrinuse|eai_again|ehostunreach|enonet|network|socket|hang ?up|timeout|timed out|429|too many requests|502|503|504|bad gateway|service unavailable|gateway|dns/i;

export function classifyCloneError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (FUNDS_RE.test(msg)) {
    return (
      "INSUFFICIENT FUNDS — your wallet does not have enough SOL for the liquidity " +
      `amount plus Raydium's 0.15 SOL pool-creation fee, rent and network fees. Top up and retry. (detail: ${msg})`
    );
  }
  if (NETWORK_RE.test(msg)) {
    return (
      "NETWORK — TrendClone could not reach the Solana RPC (Helius) or the Raydium API. " +
      "Check your internet connection / DNS / VPN and retry. (detail: " +
      `${msg})`
    );
  }
  if (/already exists/i.test(msg)) {
    return `A Raydium CPMM pool already exists for this token pair — nothing to clone. (detail: ${msg})`;
  }
  return msg;
}