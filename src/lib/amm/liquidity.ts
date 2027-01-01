import {
  CREATE_CPMM_POOL_PROGRAM,
  Percent,
  TxVersion,
} from "@raydium-io/raydium-sdk-v2";
import {
  AccountLayout,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import { getServerConnection } from "../helius";
import { getRaydium } from "./client";

const SOL_DECIMALS = 9;
const SOL_MINT = NATIVE_MINT.toBase58();

interface LoadedPool {
  raydium: Awaited<ReturnType<typeof getRaydium>>;
  poolInfo: Awaited<ReturnType<Awaited<ReturnType<typeof getRaydium>>["cpmm"]["getPoolInfoFromRpc"]>>["poolInfo"];
  poolKeys: Awaited<ReturnType<Awaited<ReturnType<typeof getRaydium>>["cpmm"]["getPoolInfoFromRpc"]>>["poolKeys"];
  rpcData: Awaited<ReturnType<Awaited<ReturnType<typeof getRaydium>>["cpmm"]["getPoolInfoFromRpc"]>>["rpcData"];
}

async function loadCpmmPool(
  userPubkey: PublicKey,
  poolId: string
): Promise<LoadedPool> {
  const raydium = await getRaydium(userPubkey);
  const { poolInfo, poolKeys, rpcData } = await raydium.cpmm.getPoolInfoFromRpc(poolId);
  if (rpcData.programId.toBase58() !== CREATE_CPMM_POOL_PROGRAM.toBase58()) {
    throw new Error("poolId is not a Raydium CPMM pool");
  }
  return { raydium, poolInfo, poolKeys, rpcData };
}

export interface AddLiquidityInput {
  userPubkey: PublicKey;
  poolId: string;
  /** Which side the user supplies: native SOL or the token. */
  side: "sol" | "token";
  /** Human-readable amount on the chosen side. */
  amount: string;
  /** Slippage tolerance in percent (default 1). */
  slippagePct?: string;
}

export interface AddLiquidityResult {
  txBase64: string;
  poolId: string;
}

// CPMM addLiquidity fixes ONE side (inputAmount + baseIn) and computes the
// other at the current pool ratio, capped by slippage. In our launch pools
// mintA is SOL (So1111... sorts lowest) and mintB is the token.
export async function buildAddLiquidityTx(input: AddLiquidityInput): Promise<AddLiquidityResult> {
  const { userPubkey, poolId, side, amount, slippagePct } = input;
  const uiAmount = Number(amount);
  if (!Number.isFinite(uiAmount) || uiAmount <= 0) {
    throw new Error("amount must be a positive number");
  }

  const { raydium, poolInfo, poolKeys } = await loadCpmmPool(userPubkey, poolId);
  const aIsSol = poolInfo.mintA.address === SOL_MINT;
  if (side === "sol" && !aIsSol && poolInfo.mintB.address !== SOL_MINT) {
    throw new Error("this pool has no SOL side");
  }
  const decimals = side === "sol" ? SOL_DECIMALS : aIsSol ? poolInfo.mintB.decimals : poolInfo.mintA.decimals;
  const inputAmount = new BN(Math.round(uiAmount * 10 ** decimals));
  const slippage = new Percent(Number(slippagePct ?? 1), 100);

  const res = await raydium.cpmm.addLiquidity({
    poolInfo,
    poolKeys,
    inputAmount,
    baseIn: side === "sol" ? aIsSol : !aIsSol,
    slippage,
    txVersion: TxVersion.V0,
    feePayer: userPubkey,
    payer: userPubkey,
  });

  return {
    txBase64: Buffer.from(res.transaction.serialize()).toString("base64"),
    poolId,
  };
}

export interface LpPositionResult {
  poolId: string;
  hasLp: boolean;
  /** User's LP balance, human-readable. */
  lpBalanceUi: string;
  /** User's share of the pool's LP supply, percent (2 decimals). */
  lpPercentOfPool: string;
  solReserveUi: string;
  tokenReserveUi: string;
  tokenMint: string;
  tokenDecimals: number;
  /** What the LP balance is worth at current reserves (100%, pre-slippage). */
  valueSolUi: string;
  valueTokenUi: string;
}

// Read-only LP position snapshot: balance, pool share, reserves, and the
// withdrawable value of the position at current reserves. CPMM fees accrue
// into the pool reserves, so the value-vs-deposit delta is the LP's fee
// earnings (combined with any price move) — there is no separate fee claim.
export async function getLpPosition(
  userPubkey: PublicKey,
  poolId: string
): Promise<LpPositionResult> {
  const { poolInfo, rpcData } = await loadCpmmPool(userPubkey, poolId);

  const lpMint = new PublicKey(poolInfo.lpMint.address);
  const lpDecimals = poolInfo.lpMint.decimals;
  const [lpAta] = PublicKey.findProgramAddressSync(
    [userPubkey.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), lpMint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
  const lpAccount = await getServerConnection().getAccountInfo(lpAta, "confirmed");

  const aIsSol = poolInfo.mintA.address === SOL_MINT;
  const tokenDecimals = aIsSol ? poolInfo.mintB.decimals : poolInfo.mintA.decimals;
  const tokenMint = aIsSol ? poolInfo.mintB.address : poolInfo.mintA.address;
  const solReserve = aIsSol ? rpcData.baseReserve : rpcData.quoteReserve;
  const tokenReserve = aIsSol ? rpcData.quoteReserve : rpcData.baseReserve;
  const lpSupply = rpcData.lpAmount;

  if (!lpAccount) {
    return {
      poolId,
      hasLp: false,
      lpBalanceUi: "0",
      lpPercentOfPool: "0",
      solReserveUi: formatUi(solReserve, SOL_DECIMALS),
      tokenReserveUi: formatUi(tokenReserve, tokenDecimals),
      tokenMint,
      tokenDecimals,
      valueSolUi: "0",
      valueTokenUi: "0",
    };
  }

  const { amount: lpBalance } = AccountLayout.decode(Buffer.from(lpAccount.data));
  const lpRaw = new BN(lpBalance.toString());
  let valueSol = new BN(0);
  let valueToken = new BN(0);
  let percentBp = "0";
  if (lpSupply.gt(new BN(0))) {
    valueSol = solReserve.mul(lpRaw).div(lpSupply);
    valueToken = tokenReserve.mul(lpRaw).div(lpSupply);
    percentBp = lpRaw.mul(new BN(10_000)).div(lpSupply).toString();
  }

  return {
    poolId,
    hasLp: true,
    lpBalanceUi: formatUi(lpRaw, lpDecimals),
    lpPercentOfPool: percentBp === "0" ? "0" : (Number(percentBp) / 100).toFixed(2),
    solReserveUi: formatUi(solReserve, SOL_DECIMALS),
    tokenReserveUi: formatUi(tokenReserve, tokenDecimals),
    tokenMint,
    tokenDecimals,
    valueSolUi: formatUi(valueSol, SOL_DECIMALS),
    valueTokenUi: formatUi(valueToken, tokenDecimals),
  };
}

export interface WithdrawLiquidityInput {
  userPubkey: PublicKey;
  poolId: string;
  /** Percentage of the wallet's LP balance to burn (0-100). */
  lpPercent: string;
  /** Slippage tolerance in percent (default 5). */
  slippagePct?: string;
}

export interface WithdrawLiquidityResult {
  txBase64: string;
  poolId: string;
  lpAmount: string;
  /** Pre-slippage estimates (ui units) of what the burn returns. */
  estSolOut: string;
  estTokenOut: string;
  estSolDecimal: number;
  estTokenDecimal: number;
}

function formatUi(raw: BN, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals) || "0";
  const frac = s.slice(s.length - decimals);
  return decimals === 0 ? whole : `${whole}.${frac}`;
}

export async function buildWithdrawLiquidityTx(
  input: WithdrawLiquidityInput
): Promise<WithdrawLiquidityResult> {
  const { userPubkey, poolId, lpPercent, slippagePct } = input;
  const pct = Number(lpPercent);
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    throw new Error("lpPercent must be between 0 and 100");
  }

  const { raydium, poolInfo, poolKeys, rpcData } = await loadCpmmPool(userPubkey, poolId);

  const lpMint = new PublicKey(poolInfo.lpMint.address);
  const [lpAta] = PublicKey.findProgramAddressSync(
    [userPubkey.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), lpMint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
  const lpAccount = await getServerConnection().getAccountInfo(lpAta, "confirmed");
  if (!lpAccount) {
    throw new Error("no LP token account found for this wallet — it holds no LP for this pool");
  }
  const { amount: lpBalance } = AccountLayout.decode(Buffer.from(lpAccount.data));
  const lpAmount = new BN(lpBalance.toString()).mul(new BN(Math.round(pct * 100))).div(new BN(10_000));
  if (lpAmount.lte(new BN(0))) {
    throw new Error("LP balance too small for that percentage");
  }

  // Pre-slippage estimates: reserves × lpAmount / lpSupply.
  const estA = rpcData.baseReserve.mul(lpAmount).div(rpcData.lpAmount);
  const estB = rpcData.quoteReserve.mul(lpAmount).div(rpcData.lpAmount);
  const aIsSol = poolInfo.mintA.address === SOL_MINT;
  const solDecimals = SOL_DECIMALS;
  const tokenDecimals = aIsSol ? poolInfo.mintB.decimals : poolInfo.mintA.decimals;
  const estSolOut = formatUi(aIsSol ? estA : estB, solDecimals);
  const estTokenOut = formatUi(aIsSol ? estB : estA, tokenDecimals);

  const slippage = new Percent(Number(slippagePct ?? 5), 100);
  const res = await raydium.cpmm.withdrawLiquidity({
    poolInfo,
    poolKeys,
    lpAmount,
    slippage,
    txVersion: TxVersion.V0,
    feePayer: userPubkey,
    payer: userPubkey,
  });

  return {
    txBase64: Buffer.from(res.transaction.serialize()).toString("base64"),
    poolId,
    lpAmount: lpAmount.toString(),
    estSolOut,
    estTokenOut,
    estSolDecimal: solDecimals,
    estTokenDecimal: tokenDecimals,
  };
}