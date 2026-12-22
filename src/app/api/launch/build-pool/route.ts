import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { buildPoolTx } from "@/lib/amm/buildPoolTx";

const decimalString = z
  .string()
  .regex(/^\d+(\.\d{1,9})?$/, "must be a positive decimal number");

// No tokenAmount field: the pooled token amount is FIXED server-side at 90% of
// supply (creator wallet keeps 10%) — see POOL_PERCENT in lib/amm/buildPoolTx.
const bodySchema = z.object({
  userPubkey: z.string().min(32).max(64),
  mintPubkey: z.string().min(32).max(64),
  solAmount: decimalString,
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
  let mintPubkey: PublicKey;
  try {
    userPubkey = new PublicKey(parsed.data.userPubkey);
    mintPubkey = new PublicKey(parsed.data.mintPubkey);
  } catch {
    return Response.json({ error: "invalid pubkey" }, { status: 400 });
  }

  try {
    const result = await buildPoolTx({
      userPubkey,
      mintPubkey,
      solAmount: parsed.data.solAmount,
    });
    return Response.json(result);
  } catch (err) {
    console.error("[launch/build-pool] failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json(
      { error: msg || "RPC build failed — check that HELLIUS_API_KEY is valid" },
      { status: 500 }
    );
  }
}