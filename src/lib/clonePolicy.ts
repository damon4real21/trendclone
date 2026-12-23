// Clone token policy (user-mandated 2026-12-19): the pool ALWAYS receives
// 90% of the minted supply; the creator's wallet keeps 10%. Enforced
// server-side in lib/amm/buildPoolTx — these constants are the shared,
// isomorphic source of truth for UI copy.
export const TOTAL_SUPPLY_UI = 1_000_000_000;
export const POOL_PERCENT = 90;
export const POOLED_TOKEN_UI = (TOTAL_SUPPLY_UI * POOL_PERCENT) / 100; // 900,000,000
export const KEPT_TOKEN_UI = TOTAL_SUPPLY_UI - POOLED_TOKEN_UI; // 100,000,000

// UI-only cost estimate shown in the clone confirmation step. Raydium charges
// a flat 0.15 SOL pool-creation fee (CREATE_CPMM_POOL_FEE_ACC); rent for the
// mint/ATA/metadata/pool accounts plus the two network fees run a few cents —
// 0.05 SOL is a conservative buffer. Nothing here feeds transaction building.
export const RAYDIUM_POOL_FEE_SOL = 0.15;
export const EST_RENT_AND_FEES_SOL = 0.05;
export const EST_OVERHEAD_SOL = RAYDIUM_POOL_FEE_SOL + EST_RENT_AND_FEES_SOL; // 0.20

export interface CloneCostEstimate {
  liquidity: number;
  poolFee: number;
  rentAndFees: number;
  total: number;
}

export function estimateCloneCost(solAmount: number): CloneCostEstimate {
  const liquidity = Number.isFinite(solAmount) && solAmount > 0 ? solAmount : 0;
  return {
    liquidity,
    poolFee: RAYDIUM_POOL_FEE_SOL,
    rentAndFees: EST_RENT_AND_FEES_SOL,
    total: liquidity + EST_OVERHEAD_SOL,
  };
}

// Every clone is labeled as an unofficial copy in its ON-CHAIN metadata name
// (the metadata URI points at the original coin's JSON, which we do not
// control, so the name is the reliable place). Enforced at submit time in
// CloneDialog — the build/sign/send pipeline is untouched.
export const UNOFFICIAL_PREFIX = "Unofficial ";
const NAME_MAX = 32; // mirrors NAME_MAX in lib/amm/buildCreateTx (server-enforced)

export function withUnofficialLabel(name: string): string {
  const trimmed = name.trim();
  if (/^unofficial\b/i.test(trimmed)) return trimmed.slice(0, NAME_MAX);
  const room = Math.max(0, NAME_MAX - UNOFFICIAL_PREFIX.length);
  return `${UNOFFICIAL_PREFIX}${trimmed.slice(0, room)}`.slice(0, NAME_MAX);
}