"use client";

import { useState } from "react";
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import type { GraduatedCoin } from "@/lib/pumpfun/graduated";
import type { TrendingCoin } from "@/lib/pumpfun/trending";
import { KEPT_TOKEN_UI, POOLED_TOKEN_UI, estimateCloneCost } from "@/lib/clonePolicy";
import { classifyCloneError } from "@/lib/client/errors";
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
  getClientRpcConnection,
  signCreateTx,
  waitForConfirmed,
} from "@/lib/client/solana";
import { CopyAddress } from "./CopyAddress";
import { CoinImage } from "./CoinImage";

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

type Phase = "idle" | "checking" | "creating" | "pool" | "recording";
type Step = "form" | "confirm";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Launch clone",
  checking: "Checking balance…",
  creating: "Creating token…",
  pool: "Creating Raydium CPMM pool…",
  recording: "Finalizing…",
};

const LAMPORTS_PER_SOL = 1e9;

const inputClass =
  "mt-1 w-full rounded-lg border border-edge bg-raise px-3 py-2 text-sm text-paper placeholder:text-fog/60 transition-colors focus:border-accent-dim";
const linkClass = "text-accent underline-offset-2 hover:underline";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
        {label}
      </dt>
      <dd className="min-w-0 truncate text-right text-sm text-paper">{children}</dd>
    </div>
  );
}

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
  const [step, setStep] = useState<Step>("form");
  const [name, setName] = useState(coin.name.slice(0, 32));
  const [symbol, setSymbol] = useState(coin.symbol.slice(0, 10));
  const [uri, setUri] = useState(coin.uri.slice(0, 200));
  const [solAmount, setSolAmount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [ackRevoked, setAckRevoked] = useState(false);
  const [balanceSol, setBalanceSol] = useState<number | null>(null);
  const [sent, setSent] = useState<{ mint: string; poolId: string; txIds: string[] } | null>(
    null
  );

  const solUi = Number(solAmount);
  const costValid = Number.isFinite(solUi) && solUi > 0;
  const cost = estimateCloneCost(costValid ? solUi : 0);
  const cloneName = name.trim();
  const insufficient = balanceSol !== null && balanceSol < cost.total;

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

  const readBalance = async (): Promise<number> => {
    if (!publicKey) throw new Error("wallet not connected");
    // web3.js 1.99.x: getBalance resolves to a bare lamport number here.
    const lamports = await getClientRpcConnection().getBalance(publicKey);
    const sol = lamports / LAMPORTS_PER_SOL;
    setBalanceSol(sol);
    return sol;
  };

  const goToConfirm = async () => {
    setError(null);
    if (!connected || !publicKey) {
      setError("Connect Phantom first (button in the top-right corner).");
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setError("Name and symbol are required.");
      return;
    }
    if (name.length > 32 || symbol.length > 10 || uri.length > 200) {
      setError("Name ≤ 32, symbol ≤ 10, URI ≤ 200 characters.");
      return;
    }
    if (!/^\d+(\.\d{1,9})?$/.test(solAmount) || !costValid) {
      setError("Initial SOL liquidity must be a positive number.");
      return;
    }
    setBusy(true);
    try {
      await readBalance();
      setStep("confirm");
    } catch (err) {
      setError(classifyCloneError(err));
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    if (!connected || !publicKey || !signTransaction) {
      setError("Connect Phantom first (button in the top-right corner).");
      return;
    }
    setBusy(true);
    setError(null);
    const walletSign = signTransaction as (t: VersionedTransaction) => Promise<VersionedTransaction>;
    try {
      // Balance pre-check so an empty wallet says INSUFFICIENT FUNDS up front
      // instead of failing mid-flow with a raw RPC error.
      setPhase("checking");
      const balSol = await readBalance();
      if (balSol < cost.total) {
        throw new Error(
          `insufficient balance — wallet has ${balSol.toFixed(4)} SOL, needs ≈ ${cost.total.toFixed(4)} SOL`
        );
      }

      // Phase 1 — SPL mint + supply + metadata + renounce authorities.
      setPhase("creating");
      const mintPair = Keypair.generate();
      const built = await buildJson<BuiltCreate>("/api/launch/build", {
        userPubkey: publicKey.toBase58(),
        mintPubkey: mintPair.publicKey.toBase58(),
        name: cloneName,
        symbol: symbol.trim(),
        uri: uri.trim(),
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
            name: cloneName,
            symbol: symbol.trim(),
            poolId: builtPool.poolId,
            sourceMint: coin.mint,
            txIds: [sig1, sig2],
            creationDate: new Date().toISOString(),
            isMigrated: true,
            pooledSol: solUi,
            pooledTokens: POOLED_TOKEN_UI,
          }),
        });
      } catch {
        // the clone exists on chain regardless of whether the record saved
      }

      setSent({ mint: built.mint, poolId: builtPool.poolId, txIds: [sig1, sig2] });
      onLaunched?.();
    } catch (err) {
      setError(classifyCloneError(err));
    } finally {
      setBusy(false);
      setPhase("idle");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-edge2 bg-panel p-6 shadow-[0_30px_90px_-20px_rgb(0_0_0/0.9)]">
        {sent ? (
          <>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ok/40 bg-ok/10">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-ok"
                  aria-hidden
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <h3 className="font-mono text-base font-bold uppercase tracking-[0.1em] text-paper">
                Clone is live — migrated
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-fog">
              No bonding curve was used. The token went straight onto a Raydium CPMM pool, so it
              is born migrated and tradable immediately.
            </p>
            <div className="space-y-2 rounded-xl border border-edge bg-raise/50 p-4 text-sm">
              <p className="break-all">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
                  mint{" "}
                </span>
                <a className={linkClass} href={solscanTokenUrl(sent.mint)} target="_blank" rel="noopener noreferrer">
                  {sent.mint}
                </a>
              </p>
              <p className="break-all">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
                  CPMM pool{" "}
                </span>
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
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
                    tx{" "}
                  </span>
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
              <p className="pt-1 text-xs text-fog">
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
            </div>
            <p className="text-xs leading-relaxed text-fog">
              Phantom shows the token automatically once it appears in your wallet (metadata is
              attached). DexScreener/Photon/Axiom index Raydium CPMM pools with liquidity on their
              own — no paid listing needed.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-accent px-5 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot"
              >
                Close
              </button>
            </div>
          </>
        ) : step === "confirm" ? (
          <>
            <div className="rounded-xl border border-danger/35 bg-danger/5 px-4 py-3">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-danger">
                Unaffiliated copy
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-paper/80">
                This creates a <strong>separate, unaffiliated token</strong>. It is not connected
                to the original project, its team, pump.fun or Raydium, and it inherits none of
                their reputation or liquidity. Cloned tokens are high-risk.
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-edge bg-raise/50 p-3.5">
              <CoinImage image={coin.image} symbol={coin.symbol} size={40} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-paper">
                  {coin.name || "(unnamed)"}{" "}
                  <span className="font-mono text-xs text-fog">{coin.symbol}</span>
                </p>
                <CopyAddress
                  value={coin.mint}
                  className="mt-0.5 max-w-full font-mono text-[11px] text-fog transition-colors hover:text-accent"
                >
                  <span className="truncate">{coin.mint}</span>
                </CopyAddress>
              </div>
            </div>

            <dl className="divide-y divide-edge/50 rounded-xl border border-edge bg-raise/50 px-4 py-2">
              <Row label="On-chain name">
                <span className="font-medium text-accent">{cloneName}</span>
              </Row>
              <Row label="Symbol">
                <span className="font-mono text-xs">{symbol.trim()}</span>
              </Row>
              <Row label="Metadata URI">
                <span className="font-mono text-[11px] text-fog">{uri.trim()}</span>
              </Row>
              <Row label="Supply policy">
                <span className="font-mono text-[11px] tabular-nums">
                  {POOLED_TOKEN_UI.toLocaleString("en-US")} → pool ·{" "}
                  {KEPT_TOKEN_UI.toLocaleString("en-US")} → you
                </span>
              </Row>
            </dl>

            <div className="rounded-xl border border-edge bg-raise/50 px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
                Estimated SOL cost
              </p>
              <dl className="mt-2 space-y-1.5 font-mono text-xs tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-fog">Initial liquidity</dt>
                  <dd className="text-paper">{cost.liquidity.toFixed(4)} SOL</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-fog">Raydium pool-creation fee</dt>
                  <dd className="text-paper">{cost.poolFee.toFixed(2)} SOL</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-fog">Rent + network fees (est.)</dt>
                  <dd className="text-paper">≈ {cost.rentAndFees.toFixed(2)} SOL</dd>
                </div>
                <div className="flex justify-between border-t border-edge pt-1.5 text-sm font-bold">
                  <dt className="text-paper">Total</dt>
                  <dd className="text-accent">≈ {cost.total.toFixed(4)} SOL</dd>
                </div>
              </dl>
              {balanceSol !== null && (
                <p
                  className={`mt-2.5 rounded-lg border px-3 py-2 font-mono text-[11px] leading-relaxed ${
                    insufficient
                      ? "border-danger/40 bg-danger/5 text-danger"
                      : "border-ok/30 bg-ok/5 text-ok"
                  }`}
                >
                  {insufficient
                    ? `INSUFFICIENT FUNDS — wallet has ${balanceSol.toFixed(4)} SOL, needs ≈ ${cost.total.toFixed(4)} SOL. Add ≈ ${(cost.total - balanceSol).toFixed(4)}+ SOL and retry.`
                    : `Wallet balance ${balanceSol.toFixed(4)} SOL — enough.`}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-danger/35 bg-danger/5 px-3.5 py-2.5 text-xs leading-relaxed text-danger">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setStep("form");
                  setError(null);
                }}
                disabled={busy}
                className="rounded-lg border border-edge2 px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-fog transition hover:bg-raise hover:text-paper disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => void launch()}
                disabled={busy || !connected || insufficient}
                className="rounded-lg bg-accent px-5 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot disabled:opacity-40"
              >
                {busy ? PHASE_LABEL[phase] : "Launch clone"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="font-mono text-base font-bold uppercase tracking-[0.1em] text-paper">
              Clone {coin.name || coin.symbol}
            </h3>
            <div className="flex items-center gap-3 rounded-xl border border-edge bg-raise/50 p-3.5">
              <CoinImage image={coin.image} symbol={coin.symbol} size={48} />
              <p className="text-xs leading-relaxed text-fog">
                {coin.image
                  ? "This logo is carried over to your clone automatically via the metadata URI below — Phantom, DexScreener and other explorers pick it up from there."
                  : "No logo could be resolved for this coin, so the clone will launch without an image. You can still edit the metadata URI below."}
              </p>
            </div>
            <label className="block text-sm text-fog">
              Name
              <input
                className={inputClass}
                value={name}
                maxLength={32}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="block text-sm text-fog">
              Symbol (max 10)
              <input
                className={inputClass}
                value={symbol}
                maxLength={10}
                onChange={(e) => setSymbol(e.target.value)}
              />
            </label>
            <label className="block text-sm text-fog">
              Metadata URI (max 200)
              <input
                className={inputClass}
                value={uri}
                maxLength={200}
                onChange={(e) => setUri(e.target.value)}
              />
            </label>
            <label className="block text-sm text-fog">
              Initial SOL liquidity
              <input
                className={inputClass}
                value={solAmount}
                inputMode="decimal"
                onChange={(e) => setSolAmount(e.target.value)}
              />
            </label>
            <p className="rounded-lg border border-edge bg-raise/50 px-3.5 py-2.5 text-xs leading-relaxed text-fog">
              Fixed policy: the pool receives {POOLED_TOKEN_UI.toLocaleString("en-US")} tokens
              (90%); your wallet keeps {KEPT_TOKEN_UI.toLocaleString("en-US")} (10%) — always. You
              need extra SOL on top for Raydium&apos;s pool-creation fee (0.15 SOL) and rent —
              next step shows the full estimate and checks your balance.
            </p>
            <p className="break-all text-xs text-fog">
              source mint:{" "}
              <a className={linkClass} href={solscanTokenUrl(coin.mint)} target="_blank" rel="noopener noreferrer">
                {coin.mint}
              </a>
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={ackRevoked}
              onClick={() => setAckRevoked((v) => !v)}
              className={`flex w-full items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                ackRevoked
                  ? "border-accent-dim bg-accent/5"
                  : "border-edge bg-raise/50 hover:border-edge2"
              }`}
            >
              <span
                aria-hidden
                className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${
                  ackRevoked ? "bg-accent" : "bg-edge2"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${
                    ackRevoked ? "left-[18px] bg-ink" : "left-0.5 bg-fog"
                  }`}
                />
              </span>
              <span className="text-xs leading-relaxed text-fog">
                <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-paper">
                  Renounce authorities — required
                </span>
                <span className="mt-1 block">
                  I understand this launch{" "}
                  <strong className="text-paper">permanently renounces mint &amp; freeze authority</strong>{" "}
                  and makes the metadata <strong className="text-paper">immutable</strong>. This is
                  irreversible — no one, not even me, can mint more tokens, freeze accounts, or edit
                  the name/symbol/URI after launch.
                </span>
              </span>
            </button>
            {error && (
              <p role="alert" className="rounded-lg border border-danger/35 bg-danger/5 px-3.5 py-2.5 text-xs leading-relaxed text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg border border-edge2 px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-fog transition hover:bg-raise hover:text-paper disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void goToConfirm()}
                disabled={busy || !connected || !ackRevoked}
                title={
                  connected && !ackRevoked
                    ? "Turn on the renounce-authorities switch to continue"
                    : undefined
                }
                className="rounded-lg bg-accent px-5 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot disabled:opacity-40"
              >
                {busy ? "Checking…" : connected ? "Review & confirm" : "Connect wallet"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}