// Resolves the display image for a pump.fun coin from its CreateEvent `uri`.
// Observed 2026-12-21: the `uri` IS the metadata JSON URL (forms:
// https://ipfs.io/ipfs/<cid>, https://mint-cdn.pages.dev/metadata/<uuid>,
// creator-run hosts) and the JSON carries an `image` field (direct URL or
// another IPFS CID). ipfs.io / dweb.link / w3s.link are 429- or
// Cloudflare-challenge-walled for non-browser fetches ("switching to a
// service worker gateway only") and would also fail in a browser <img>, so
// every IPFS URL — both the metadata fetch and the displayed image — is
// rewritten to Pinata's public gateway, which serves the same CIDs.

const IPFS_GATEWAY_PREFIX = "https://gateway.pinata.cloud/ipfs/";

const REWRITTEN_IPFS_HOSTS = new Set([
  "ipfs.io",
  "dweb.link",
  "w3s.link",
  "cloudflare-ipfs.com",
  "ipfs.4everland.xyz",
]);

const FETCH_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 262_144;

function rewriteIpfsGateway(raw: string): string | null {
  if (raw.startsWith("ipfs://")) {
    const cid = raw.slice("ipfs://".length).replace(/^ipfs\//, "");
    return cid ? IPFS_GATEWAY_PREFIX + cid : null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (REWRITTEN_IPFS_HOSTS.has(url.hostname.toLowerCase())) {
    const match = url.pathname.match(/^\/ipfs\/(.+)$/);
    if (match) return IPFS_GATEWAY_PREFIX + match[1];
  }
  return raw;
}

// The uri/image come from on-chain event data (creator-controlled), so the
// server must not be pointed at internal hosts. Redirects are not followed
// (redirect: "manual") so a public host cannot bounce the fetch inward.
function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/.test(h)) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return a >= 224;
  }
  if (h.includes(":")) {
    if (h === "::" || h === "::1") return true;
    if (h.startsWith("::ffff:")) return isBlockedHostname(h.slice(7));
    if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true;
  }
  return false;
}

function isSafeImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  return !isBlockedHostname(url.hostname);
}

async function readBodyCapped(res: Response): Promise<string | null> {
  const declared = res.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) return null;
  if (!res.body) {
    const text = await res.text();
    return text.length <= MAX_BODY_BYTES ? text : null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function resolveCoinImage(uri: string): Promise<string | null> {
  const fetchUrl = rewriteIpfsGateway(uri);
  if (!fetchUrl || !isSafeImageUrl(fetchUrl)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(fetchUrl, {
      signal: ctrl.signal,
      redirect: "manual",
      headers: { accept: "application/json, image/*, */*;q=0.8" },
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (contentType.startsWith("image/")) return fetchUrl;
    const body = await readBodyCapped(res);
    if (body === null) return null;
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return null;
    }
    if (!json || typeof json !== "object") return null;
    const image = (json as Record<string, unknown>).image;
    if (typeof image !== "string" || image.trim() === "") return null;
    const normalized = rewriteIpfsGateway(image.trim());
    if (!normalized || !isSafeImageUrl(normalized)) return null;
    return normalized;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}