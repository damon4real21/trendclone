import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getLpPosition } from "@/lib/amm/liquidity";

const bodySchema = z.object({
  userPubkey: z.string().min(32).max(64),
  poolId: z.string().min(32).max(64),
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
    const position = await getLpPosition(userPubkey, parsed.data.poolId);
    return Response.json(position);
  } catch (err) {
    console.error("[liquidity/position] failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json(
      { error: msg || "RPC position fetch failed — check that HELLIUS_API_KEY is valid" },
      { status: 500 }
    );
  }
}