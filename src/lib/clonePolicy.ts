// Clone token policy (user-mandated 2026-12-19): the pool ALWAYS receives
// 90% of the minted supply; the creator's wallet keeps 10%. Enforced
// server-side in lib/amm/buildPoolTx — these constants are the shared,
// isomorphic source of truth for UI copy.
export const TOTAL_SUPPLY_UI = 1_000_000_000;
export const POOL_PERCENT = 90;
export const POOLED_TOKEN_UI = (TOTAL_SUPPLY_UI * POOL_PERCENT) / 100; // 900,000,000
export const KEPT_TOKEN_UI = TOTAL_SUPPLY_UI - POOLED_TOKEN_UI; // 100,000,000