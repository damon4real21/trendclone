import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const PLACEHOLDER = "PASTE_YOUR_HELIUS_KEY_HERE";

let envLoaded = false;

export function loadServerEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  const candidates = [
    resolve(process.cwd(), ".env.local"),
    resolve(process.cwd(), "..", ".env.local"),
  ];
  for (const path of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ path)) {
      loadDotenv({ path });
      break;
    }
  }
}

export function getHeliusApiKey(): string {
  loadServerEnv();
  const key = process.env.HELIUS_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "HELIUS_API_KEY is not set. Put it in .env.local at the repo root (or trendclone/.env.local)."
    );
  }
  if (key === PLACEHOLDER) {
    throw new Error(
      "HELIUS_API_KEY is still the placeholder value. Replace it before any live call."
    );
  }
  // People often paste the full RPC URL instead of the bare key — accept both.
  if (/^https?:\/\//i.test(key)) {
    let url: URL;
    try {
      url = new URL(key);
    } catch {
      throw new Error("HELIUS_API_KEY looks like a URL but is not parseable. Paste the bare API key.");
    }
    const extracted = url.searchParams.get("api-key");
    if (!extracted) {
      throw new Error(
        "HELIUS_API_KEY is an RPC URL without an api-key parameter. Paste the bare API key or the full URL containing ?api-key=..."
      );
    }
    return extracted;
  }
  return key;
}