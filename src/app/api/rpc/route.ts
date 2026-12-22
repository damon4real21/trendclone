import { heliusHttpUrl } from "@/lib/cluster";
import { RPC_METHOD_ALLOWLIST, rateLimitOk } from "@/lib/rpc/allowlist";

interface RpcRequest {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: unknown;
}

export async function POST(req: Request): Promise<Response> {
  let body: RpcRequest;
  try {
    body = (await req.json()) as RpcRequest;
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } },
      { status: 400 }
    );
  }

  const method = body.method;
  if (typeof method !== "string" || !RPC_METHOD_ALLOWLIST.has(method)) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: body.id ?? null,
        error: { code: -32601, message: "method not allowed" },
      },
      { status: 403 }
    );
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimitOk(ip)) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: body.id ?? null,
        error: { code: -32005, message: "rate limited" },
      },
      { status: 429 }
    );
  }

  try {
    const upstream = await fetch(heliusHttpUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: body.id ?? 1,
        method,
        params: Array.isArray(body.params) ? body.params : [],
      }),
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.ok ? 200 : upstream.status,
      headers: { "content-type": "application/json" },
    });
  } catch (err) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: body.id ?? null,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : "upstream error",
        },
      },
      { status: 502 }
    );
  }
}