"use client";

import { useState } from "react";
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import type { GraduatedCoin } from "@/lib/pumpfun/graduated";
import type { TrendingCoin } from "@/lib/pumpfun/trending";
import { KEPT_TOKEN_UI, POOLED_TOKEN_UI } from "@/lib/clonePolicy";
import { CoinImage } from "./CoinImage";
import {
  axiomUrl,
  dexscreenerUrl,
  photonUrl,
  raydiumSwapUrl,
  solscanAccountUrl,
  solscanTokenUrl,
  solscanTxUrl,
} from "@/lib/links";
import {
  base64ToBytes,
  bytesToBase64,
  signCreateTx,
  waitForConfirmed,
} from "@/lib/client/solana";

interface BuiltCreate {
  txBase64: string;
  mint: string;
  tokenAccount: string;
  metadataAccount: string;
}

interface BuiltPool {
  txBase64: string;
  mint: string;
  poolId: string;
}

type Phase = "idle" | "creating" | "pool" | "recording";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Launch clone",
  creating: "Creating token…",
  pool: "Creating Raydium CPMM pool…",
  recording: "Finalizing…",
};

export function CloneDialog({
  coin,
  onClose,
  onLaunched,
}: {
  coin: TrendingCoin | GraduatedCoin;
  onClose: () => void;
  onLaunched?: () => void;
}) {
  const { publicKey, signTransaction, connected } = useWallet();
  const [name, setName] = useState(coin.name.slice(0, 32));
  const [symbol, setSymbol] = useState(coin.symbol.slice(0, 10));
  const [uri, setUri] = useState(coin.uri.slice(0, 200));
  const [solAmount, setSolAmount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ mint: string; poolId: string; txIds: string[] } | null>(null);

  const sendBase64 = async (base64: string): Promise<string> => {
    const sendRes = await fetch("/api/rpc/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ base64 }),
    });
    if (!sendRes.ok) {
      throw new Error((await sendRes.text()) || `send failed (HTTP ${sendRes.status})`);
    }
    const sendJson = (await sendRes.json()) as {
      result?: string;
      error?: { message?: string } | string;
    };
    if (typeof sendJson.result !== "string") {
      const msg =
        typeof sendJson.error === "string" ? sendJson.error : sendJson.error?.message;
      throw new Error(msg || "transaction was rejected");
    }
    return sendJson.result;
  };

  const buildJson = async <T,>(url: string, body: unknown): Promise<T> => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error((await res.text()) || `build failed (HTTP ${res.status})`);
    }
    return (await res.json()) as T;
  };

  const launch = async () => {
    if (!connected || !publicKey || !signTransaction) {
      setError("Connect Phantom first.");
      return;
    }
    setBusy(true);
    setError(null);
    const walletSign = signTransaction as (t: VersionedTransaction) => Promise<VersionedTransaction>;
    try {
      // Phase 1 — SPL mint + supply + metadata + renounce authorities.
      setPhase("creating");
      const mintPair = Keypair.generate();
      const built = await buildJson<BuiltCreate>("/api/launch/build", {
        userPubkey: publicKey.toBase58(),
        mintPubkey: mintPair.publicKey.toBase58(),
        name,
        symbol,
        uri,
      });
      const tx1 = VersionedTransaction.deserialize(base64ToBytes(built.txBase64));
      const signed1 = await signCreateTx(tx1, [mintPair], walletSign);
      const sig1 = await sendBase64(bytesToBase64(signed1.serialize()));
      await waitForConfirmed(sig1);

      // Phase 2 — Raydium CPMM pool seeded with token + SOL.
      setPhase("pool");
      const builtPool = await buildJson<BuiltPool>("/api/launch/build-pool", {
        userPubkey: publicKey.toBase58(),
        mintPubkey: built.mint,
        solAmount,
      });
      const tx2 = VersionedTransaction.deserialize(base64ToBytes(builtPool.txBase64));
      const signed2 = await signCreateTx(tx2, [], walletSign);
      const sig2 = await sendBase64(bytesToBase64(signed2.serialize()));
      await waitForConfirmed(sig2);

      // Record the migrated clone (best effort).
      setPhase("recording");
      try {
        await fetch("/api/user-data", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            wallet: publicKey.toBase58(),
            mint: built.mint,
            name,
            symbol,
            poolId: builtPool.poolId,
            sourceMint: coin.mint,
            txIds: [sig1, sig2],
            creationDate: new Date().toISOString(),
            isMigrated: true,
          }),
        });
      } catch {
        // the clone exists on chain regardless of whether the record saved
      }

      setSent({ mint: built.mint, poolId: builtPool.poolId, txIds: [sig1, sig2] });
      onLaunched?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setPhase("idle");
    }
  };

  const inputClass =
    "mt-1 w-full rounded border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-800";
  const linkClass = "text-blue-600 hover:underline dark:text-blue-400";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900">
        {sent ? (
          <>
            <h3 className="text-lg font-semibold">Clone is live — migrated</h3>
            <p className="text-sm text-zinc-500">
              No bonding curve was used. The token went straight onto a Raydium CPMM pool, so it is
              born migrated and tradable immediately.
            </p>
            <div className="space-y-2 text-sm">
              <p className="break-all">
                mint:{" "}
                <a
                  className={linkClass}
                  href={solscanTokenUrl(sent.mint)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {sent.mint}
                </a>
              </p>
              <p className="break-all">
                CPMM pool:{" "}
                <a
                  className={linkClass}
                  href={solscanAccountUrl(sent.poolId)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {sent.poolId}
                </a>
              </p>
              {sent.txIds.map((sig) => (
                <p key={sig} className="break-all">
                  tx:{" "}
                  <a
                    className={linkClass}
                    href={solscanTxUrl(sig)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {sig}
                  </a>
                </p>
              ))}
              <p className="text-xs">
                Track on:{" "}
                <a className={linkClass} href={dexscreenerUrl(sent.poolId)} target="_blank" rel="noopener noreferrer">
                  DexScreener
                </a>{" "}
                ·{" "}
                <a className={linkClass} href={axiomUrl(sent.mint)} target="_blank" rel="noopener noreferrer">
                  Axiom
                </a>{" "}
                ·{" "}
                <a className={linkClass} href={photonUrl(sent.mint)} target="_blank" rel="noopener noreferrer">
                  Photon
                </a>{" "}
                ·{" "}
                <a className={linkClass} href={raydiumSwapUrl(sent.mint)} target="_blank" rel="noopener noreferrer">
                  Raydium
                </a>
              </p>
              <p className="text-xs text-zinc-500">
                Phantom shows the token automatically once it appears in your wallet (metadata is
                attached). DexScreener/Photon/Axiom index Raydium CPMM pools with liquidity on
                their own — no paid listing needed.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-black px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-black"
              >
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="text-lg font-semibold">Clone {coin.name || coin.symbol}</h3>
            <p className="text-sm text-zinc-500">
              Creates the token (SPL + metadata, authorities renounced) and seeds a Raydium CPMM
              pool on Solana mainnet — straight to migrated, no bonding curve. Your wallet pays
              network fees, rent and Raydium&apos;s pool-creation fee. TrendClone takes no fee.
            </p>
            <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
              <CoinImage image={coin.image} symbol={coin.symbol} size={48} />
              <p className="text-xs text-zinc-500">
                {coin.image
                  ? "This logo is carried over to your clone automatically via the metadata URI below — Phantom, DexScreener and other explorers pick it up from there."
                  : "No logo could be resolved for this coin, so the clone will launch without an image. You can still edit the metadata URI below."}
              </p>
            </div>
            <label className="block text-sm">
              Name
              <input
                className={inputClass}
                value={name}
                maxLength={32}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Symbol (max 10)
              <input
                className={inputClass}
                value={symbol}
                maxLength={10}
                onChange={(e) => setSymbol(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Metadata URI (max 200)
              <input
                className={inputClass}
                value={uri}
                maxLength={200}
                onChange={(e) => setUri(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Initial SOL liquidity
              <input
                className={inputClass}
                value={solAmount}
                onChange={(e) => setSolAmount(e.target.value)}
              />
            </label>
            <p className="text-xs text-zinc-500">
              Fixed policy: the pool receives {POOLED_TOKEN_UI.toLocaleString("en-US")} tokens
              (90%); your wallet keeps {KEPT_TOKEN_UI.toLocaleString("en-US")} (10%) — always.
              You need extra SOL on top for Raydium&apos;s pool-creation fee (0.15 SOL) and rent.
            </p>
            <p className="break-all text-xs text-zinc-400">
              source mint:{" "}
              <a
                href={`https://solscan.io/token/${coin.mint}`}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {coin.mint}
              </a>
            </p>
            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded border border-zinc-300 px-4 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void launch()}
                disabled={busy || !connected}
                className="rounded bg-black px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-black"
              >
                {busy ? PHASE_LABEL[phase] : connected ? "Launch clone" : "Connect wallet"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}