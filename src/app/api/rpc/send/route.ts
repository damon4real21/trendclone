import { Transaction, VersionedTransaction } from "@solana/web3.js";
import { heliusHttpUrl } from "@/lib/cluster";

const MAX_B64_LEN = 2048;
const MAX_RAW_BYTES = 1232;

export async function POST(req: Request): Promise<Response> {
  let body: { base64?: unknown };
  try {
    body = (await req.json()) as { base64?: unknown };
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const b64 = body.base64;
  if (typeof b64 !== "string" || b64.length === 0 || b64.length > MAX_B64_LEN) {
    return Response.json({ error: "base64 payload missing or too large" }, { status: 400 });
  }

  const raw = Buffer.from(b64, "base64");
  if (raw.length === 0 || raw.length > MAX_RAW_BYTES) {
    return Response.json({ error: "transaction size out of bounds" }, { status: 400 });
  }

  try {
    const bytes = new Uint8Array(raw);
    if (bytes[0] === 0x80 || bytes[0] === 0x81) {
      const tx = VersionedTransaction.deserialize(bytes);
      if (tx.message.staticAccountKeys.length === 0) {
        throw new Error("no fee payer");
      }
    } else {
      const tx = Transaction.from(bytes);
      if (!tx.feePayer) {
        throw new Error("no fee payer");
      }
    }
  } catch {
    return Response.json({ error: "not a decodable transaction" }, { status: 400 });
  }

  try {
    const upstream = await fetch(heliusHttpUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "sendTransaction",
        params: [b64, { encoding: "base64" }],
      }),
    });
    const data = (await upstream.json()) as unknown;
    return Response.json(data, { status: 200 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "upstream error" },
      { status: 502 }
    );
  }
}