// Provenance: @pump-fun/pump-sdk@4.3.1 (github.com/pump-fun/pump-sdk), file src/idl/pump.json.
// Program address verified against the IDL "address" field.
export const PUMP_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
// 2026-12-19 (verified against live CreateEvent logs): pump.fun SOL-quoted coins now
// report quoteMint = the system program id as a native-SOL sentinel (account owner
// NativeLoader1111111111111111111111111111111, size 21), not the WSOL mint.
export const NATIVE_SOL_QUOTE_SENTINEL = "11111111111111111111111111111111";

export const CREATE_EVENT_DISCRIMINATOR = [27, 114, 169, 77, 222, 235, 99, 118] as const;

export const BONDING_CURVE_ACCOUNT_DISCRIMINATOR = [23, 183, 248, 55, 96, 216, 172, 96] as const;

// BondingCurve account layout: 8-byte anchor account discriminator, then the
// struct fields from the IDL "BondingCurve" type in declared order.
// Offsets are absolute positions within account data. The account has grown to
// 206 bytes (2026-12-19 live check) but these leading offsets are unchanged —
// verified against live CreateEvent + curve account pairs (creator/quoteMint/
// mayhem mode all cross-match). BONDING_CURVE_ACCOUNT_SIZE stays 166 as the
// minimum-size guard.
export const BONDING_CURVE_OFFSETS = {
  virtualTokenReserves: 8,
  virtualQuoteReserves: 16,
  realTokenReserves: 24,
  realQuoteReserves: 32,
  tokenTotalSupply: 40,
  complete: 48,
  creator: 49,
  isMayhemMode: 81,
  isCashbackCoin: 82,
  quoteMint: 83,
  creatorFeeBps: 115,
  canEditCreatorFee: 123,
  isHolderReward: 124,
  creatorFee: 125,
  protocolFees: 133,
  depth: 141,
  initialVirtualQuoteReserves: 142,
  postCompleteBaseOut: 150,
  postCompleteQuoteIn: 158,
} as const;

export const BONDING_CURVE_ACCOUNT_SIZE = 166;

// Quote mints that mean "SOL-quoted" for the trending feed.
export const SOL_QUOTE_MINTS: ReadonlySet<string> = new Set([WSOL_MINT, NATIVE_SOL_QUOTE_SENTINEL]);

export const PROGRAM_LOG_DATA_PREFIX = "Program data: ";

// "Top Market Cap" tab — reworked 2026-12-21 per user request: it now lists
// GRADUATED pump.fun coins only (PumpSwap pools via GeckoTerminal; bonding-
// curve coins are excluded — they cap out at ~411 SOL ≈ $24k mcap anyway).
// USD market-cap band for the tab (user-specified: 100k to 20 million).
export const MARKETCAP_TAB_MIN_USD = 100_000;
export const MARKETCAP_TAB_MAX_USD = 20_000_000;

// A coin whose PumpSwap pool was created within this window is badged
// "NEWLY GRADUATED"; older coins instead show "graduated <age>" (e.g.
// "9mo ago", "1w ago") per user request.
export const NEWLY_GRADUATED_WINDOW_MS = 72 * 60 * 60 * 1000;