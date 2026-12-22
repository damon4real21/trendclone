import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { buildAddLiquidityTx } from "@/lib/amm/liquidity";

const decimalString = z
  .string()
  .regex(/^\d+(\.\d{1,9})?$/, "must be a positive decimal number");

const bodySchema = z.object({
  userPubkey: z.string().min(32).max(64),
  poolId: z.string().min(32).max(64),
  side: z.enum(["sol", "token"]),
  amount: decimalString,
  slippagePct: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues.map((i) => i.message).join("; ") },
      { status: 400 }
    );
  }

  let userPubkey: PublicKey;
  try {
    userPubkey = new PublicKey(parsed.data.userPubkey);
  } catch {
    return Response.json({ error: "invalid pubkey" }, { status: 400 });
  }

  try {
    const result = await buildAddLiquidityTx({
      userPubkey,
      poolId: parsed.data.poolId,
      side: parsed.data.side,
      amount: parsed.data.amount,
      slippagePct: parsed.data.slippagePct,
    });
    return Response.json(result);
  } catch (err) {
    console.error("[liquidity/add] failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json(
      { error: msg || "RPC build failed — check that HELLIUS_API_KEY is valid" },
      { status: 500 }
    );
  }
}