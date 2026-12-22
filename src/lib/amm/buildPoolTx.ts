import {
  CREATE_CPMM_POOL_FEE_ACC,
  CREATE_CPMM_POOL_PROGRAM,
  TxVersion,
} from "@raydium-io/raydium-sdk-v2";
import { NATIVE_MINT } from "@solana/spl-token";
import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import { getRaydium } from "./client";

export interface BuildPoolTxInput {
  userPubkey: PublicKey;
  mintPubkey: PublicKey;
  /** Human-readable SOL amount. */
  solAmount: string;
}

import { POOL_PERCENT } from "../clonePolicy";

export interface BuildPoolTxResult {
  txBase64: string;
  mint: string;
  poolId: string;
}

const TOKEN_DECIMALS = 6;
const LAMPORTS_PER_SOL = 1e9;

// moontokens structure (REA-verified 2026-12-19): Raydium CPMM pool, created
// straight against the token mint — no bonding curve, no LaunchLab, no AMM v4
// OpenBook market. Parameters mirror their production call exactly:
// programId + poolFeeAccount from the SDK constants, feeConfig = first entry of
// api.getCpmmConfigs(), startTime 0, associatedOnly false, LEGACY tx, and
// ownerInfo.useSOLBalance true (the SDK provisions a temporary seeded WSOL
// account for the SOL side and closes it after pool creation).
export async function buildPoolTx(input: BuildPoolTxInput): Promise<BuildPoolTxResult> {
  const { userPubkey, mintPubkey, solAmount } = input;

  const solUi = Number(solAmount);
  if (!Number.isFinite(solUi) || solUi <= 0) {
    throw new Error("solAmount must be a positive number");
  }
  // Fixed 90% of supply goes into the pool (10% stays in the creator wallet).
  const tokenBaseUnits = new BN(POOL_PERCENT * 10 ** (TOKEN_DECIMALS + 6)); // 900e6 * 1e6 = 9e14
  const solLamports = new BN(Math.floor(solUi * LAMPORTS_PER_SOL));

  const raydium = await getRaydium(userPubkey);

  const mintInfo = await raydium.token.getTokenInfo(mintPubkey.toBase58());
  const solInfo = await raydium.token.getTokenInfo(NATIVE_MINT.toBase58());

  const configs = await raydium.api.getCpmmConfigs();
  if (!configs || configs.length === 0) {
    throw new Error("Raydium API returned no CPMM fee configs");
  }

  const existing = await raydium.api.fetchPoolByMints({
    mint1: mintPubkey.toBase58(),
    mint2: NATIVE_MINT.toBase58(),
  });
  const dupe = (existing?.data ?? []).find((p) => p.programId === CREATE_CPMM_POOL_PROGRAM.toBase58());
  if (dupe) {
    throw new Error("a Raydium CPMM pool already exists for this token pair");
  }

  const res = await raydium.cpmm.createPool({
    programId: CREATE_CPMM_POOL_PROGRAM,
    poolFeeAccount: CREATE_CPMM_POOL_FEE_ACC,
    mintA: mintInfo,
    mintB: solInfo,
    mintAAmount: tokenBaseUnits,
    mintBAmount: solLamports,
    startTime: new BN(0),
    feeConfig: configs[0],
    feePayer: userPubkey,
    associatedOnly: false,
    // V0, not moontokens' LEGACY: the server builds this transaction unsigned
    // (no wallet keypair server-side) and a legacy Transaction cannot be
    // serialized without signatures — VersionedTransaction can. The on-chain
    // instructions are identical.
    txVersion: TxVersion.V0,
    ownerInfo: { useSOLBalance: true, feePayer: userPubkey },
  });

  return {
    txBase64: Buffer.from(res.transaction.serialize()).toString("base64"),
    mint: mintPubkey.toBase58(),
    poolId: res.extInfo.address.poolId.toBase58(),
  };
}