import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import {
  NAME_MAX,
  SYMBOL_MAX,
  URI_MAX,
  buildCreateTx,
} from "@/lib/amm/buildCreateTx";

const bodySchema = z.object({
  userPubkey: z.string().min(32).max(64),
  mintPubkey: z.string().min(32).max(64),
  name: z.string().min(1).max(NAME_MAX),
  symbol: z.string().min(1).max(SYMBOL_MAX),
  uri: z.string().min(1).max(URI_MAX),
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
    const result = await buildCreateTx({
      userPubkey,
      mintPubkey,
      name: parsed.data.name,
      symbol: parsed.data.symbol,
      uri: parsed.data.uri,
    });
    return Response.json(result);
  } catch (err) {
    console.error("[launch/build] failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json(
      { error: msg || "RPC build failed — check that HELLIUS_API_KEY is valid" },
      { status: 500 }
    );
  }
}