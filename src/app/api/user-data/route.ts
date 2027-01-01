import { connection } from "next/server";
import { z } from "zod";
import { appendCloneRecord, listCloneRecords } from "@/lib/userdata";

const recordSchema = z.object({
  wallet: z.string().min(32).max(64),
  mint: z.string().min(32).max(64),
  name: z.string().min(1).max(64),
  symbol: z.string().min(1).max(16),
  poolId: z.string().min(32).max(64),
  sourceMint: z.string().min(32).max(64),
  txIds: z.array(z.string().min(32).max(128)).max(4),
  creationDate: z.string().min(1).max(64),
  isMigrated: z.literal(true),
  pooledSol: z.number().positive().optional(),
  pooledTokens: z.number().positive().optional(),
});

export async function GET(req: Request): Promise<Response> {
  await connection();
  const wallet = new URL(req.url).searchParams.get("wallet") ?? undefined;
  const records = await listCloneRecords(wallet);
  return Response.json({ records });
}

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = recordSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues.map((i) => i.message).join("; ") },
      { status: 400 }
    );
  }

  try {
    await appendCloneRecord(parsed.data);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}