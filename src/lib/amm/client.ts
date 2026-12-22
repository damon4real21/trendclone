import { Raydium } from "@raydium-io/raydium-sdk-v2";
import { Connection, PublicKey } from "@solana/web3.js";
import { heliusHttpUrl } from "../cluster";

let cached: Raydium | null = null;
let cachedOwner: string | null = null;

export async function getRaydium(owner: PublicKey): Promise<Raydium> {
  const ownerKey = owner.toBase58();
  if (cached && cachedOwner === ownerKey) return cached;
  const connection = new Connection(heliusHttpUrl(), "confirmed");
  const raydium = await Raydium.load({
    owner,
    connection,
    cluster: "mainnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "finalized",
  });
  cached = raydium;
  cachedOwner = ownerKey;
  return raydium;
}