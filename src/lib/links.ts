// External tracker/explorer link builders for cloned tokens and their pools.
// Phantom needs no link: a token with metadata + a balance shows up in the
// wallet's asset list automatically. GMGN/FOMO were dropped (bot-walled,
// unverifiable formats) per user request 2026-12-19.
export const SOL_MINT_BASE58 = "So11111111111111111111111111111111111111112";

export function solscanTokenUrl(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}

export function solscanAccountUrl(account: string): string {
  return `https://solscan.io/account/${account}`;
}

export function solscanTxUrl(signature: string): string {
  return `https://solscan.io/tx/${signature}`;
}

export function dexscreenerUrl(poolId: string): string {
  return `https://dexscreener.com/solana/${poolId}`;
}

// Best-effort formats — Axiom is behind a bot wall (403 to probes) and Photon
// only answers 200 on its root with a ?mint= query param; both could not be
// fully verified from this network. If a link opens the wrong page, tell the
// agent and it will fix the format.
export function axiomUrl(mint: string): string {
  return `https://axiom.trade/t/${mint}`;
}

export function photonUrl(mint: string): string {
  return `https://photon-sol.com/?mint=${mint}`;
}

export function raydiumSwapUrl(mint: string): string {
  return `https://raydium.io/swap/?inputMint=${SOL_MINT_BASE58}&outputMint=${mint}`;
}