import { Connection, Keypair, VersionedTransaction } from "@solana/web3.js";

let clientConnection: Connection | null = null;

export function getClientRpcConnection(): Connection {
  if (!clientConnection) {
    // web3.js 1.99.x Connection REJECTS relative endpoints ("Endpoint URL
    // must start with http:/https:") — resolve against the page origin so the
    // browser-side Connection still proxies through /api/rpc.
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    clientConnection = new Connection(`${origin}/api/rpc`, "confirmed");
  }
  return clientConnection;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

// V0 (VersionedTransaction) signing: the wallet signs first, then extra
// keypairs (the generated mint keypair, needed for SystemProgram.createAccount
// in phase 1) are merged in. web3.js v1 asymmetry: VersionedTransaction.sign()
// takes an ARRAY; legacy Transaction.sign() is variadic. Keypair has no .sign().
export async function signCreateTx(
  tx: VersionedTransaction,
  extraSigners: Keypair[],
  walletSign: (t: VersionedTransaction) => Promise<VersionedTransaction>
): Promise<VersionedTransaction> {
  const walletSigned = await walletSign(tx);
  if (extraSigners.length > 0) {
    walletSigned.sign(extraSigners);
  }
  return walletSigned;
}

export async function waitForConfirmed(signature: string, timeoutMs = 180_000): Promise<void> {
  const connection = getClientRpcConnection();
  const started = Date.now();
  for (;;) {
    const res = await connection.getSignatureStatuses([signature]);
    const entry = res.value[0];
    if (entry) {
      if (entry.err) {
        // include the on-chain error so the UI classifier can tell, e.g.,
        // insufficient-funds rejections apart from generic failures
        throw new Error(`transaction failed on chain: ${JSON.stringify(entry.err)}`);
      }
      if (entry.confirmationStatus === "confirmed" || entry.confirmationStatus === "finalized") {
        return;
      }
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error("transaction confirmation timed out");
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}