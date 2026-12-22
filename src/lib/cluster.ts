import { getHeliusApiKey } from "./env";

export const CLUSTER = "mainnet-beta" as const;

export function heliusHttpUrl(): string {
  return `https://mainnet.helius-rpc.com/?api-key=${getHeliusApiKey()}`;
}

export function heliusWsUrl(): string {
  return `wss://mainnet.helius-rpc.com/?api-key=${getHeliusApiKey()}`;
}