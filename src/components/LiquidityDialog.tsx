"use client";

import { useState } from "react";
import { VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import type { CloneRecord } from "@/lib/userdata";
import { classifyCloneError } from "@/lib/client/errors";
import { solscanTxUrl } from "@/lib/links";
import { base64ToBytes, bytesToBase64, signCreateTx, waitForConfirmed } from "@/lib/client/solana";

type Tab = "add" | "remove";
type Busy = null | "add" | "remove-preview" | "remove-confirm";

interface Preview {
  lpAmount: string;
  estSolOut: string;
  estTokenOut: string;
}

const inputClass =
  "mt-1 w-full rounded-lg border border-edge bg-raise px-3 py-2 text-sm text-paper placeholder:text-fog/60 transition-colors focus:border-accent-dim";
const linkClass = "text-accent underline-offset-2 hover:underline";
const primaryBtn =
  "rounded-lg bg-accent px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink transition hover:bg-accent-hot disabled:opacity-40";
const ghostBtn =
  "rounded-lg border border-edge2 px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-fog transition hover:bg-raise hover:text-paper disabled:opacity-50";

export function LiquidityDialog({
  record,
  onClose,
}: {
  record: CloneRecord;
  onClose: () => void;
}) {
  const { publicKey, signTransaction, connected } = useWallet();
  const [tab, setTab] = useState<Tab>("add");
  const [side, setSide] = useState<"sol" | "token">("sol");
  const [amount, setAmount] = useState("");
  const [addSlippage, setAddSlippage] = useState("1");
  const [lpPercent, setLpPercent] = useState("25");
  const [removeSlippage, setRemoveSlippage] = useState("5");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ op: Tab; signature: string } | null>(null);

  const walletSign = signTransaction as unknown as (
    t: VersionedTransaction
  ) => Promise<VersionedTransaction>;

  const postJson = async (url: string, body: unknown): Promise<Record<string, unknown>> => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error((await res.text()) || `request failed (HTTP ${res.status})`);
    }
    return (await res.json()) as Record<string, unknown>;
  };

  const sendBuiltTx = async (txBase64: string): Promise<string> => {
    const tx = VersionedTransaction.deserialize(base64ToBytes(txBase64));
    const signed = await signCreateTx(tx, [], walletSign);
    const sendJson = (await postJson("/api/rpc/send", {
      base64: bytesToBase64(signed.serialize()),
    })) as { result?: string; error?: { message?: string } | string };
    if (typeof sendJson.result !== "string") {
      const msg = typeof sendJson.error === "string" ? sendJson.error : sendJson.error?.message;
      throw new Error(msg || "transaction was rejected");
    }
    return sendJson.result;
  };

  const submitAdd = async () => {
    if (!connected || !publicKey) {
      setError("Connect Phantom first (button in the top-right corner).");
      return;
    }
    if (!/^\d+(\.\d{1,9})?$/.test(amount) || Number(amount) <= 0) {
      setError("Enter a positive amount.");
      return;
    }
    setBusy("add");
    setError(null);
    try {
      const built = (await postJson("/api/liquidity/add", {
        userPubkey: publicKey.toBase58(),
        poolId: record.poolId,
        side,
        amount,
        slippagePct: addSlippage,
      })) as { txBase64?: string };
      if (typeof built.txBase64 !== "string") throw new Error("build returned no transaction");
      const sig = await sendBuiltTx(built.txBase64);
      await waitForConfirmed(sig);
      setDone({ op: "add", signature: sig });
    } catch (err) {
      setError(classifyCloneError(err));
    } finally {
      setBusy(null);
    }
  };

  const previewRemove = async () => {
    if (!connected || !publicKey) {
      setError("Connect Phantom first (button in the top-right corner).");
      return;
    }
    setBusy("remove-preview");
    setError(null);
    try {
      const json = (await postJson("/api/liquidity/remove", {
        userPubkey: publicKey.toBase58(),
        poolId: record.poolId,
        lpPercent,
        slippagePct: removeSlippage,
      })) as { lpAmount?: string; estSolOut?: string; estTokenOut?: string };
      if (typeof json.lpAmount !== "string") throw new Error("preview failed");
      setPreview({
        lpAmount: json.lpAmount,
        estSolOut: json.estSolOut ?? "?",
        estTokenOut: json.estTokenOut ?? "?",
      });
    } catch (err) {
      setError(classifyCloneError(err));
    } finally {
      setBusy(null);
    }
  };

  const confirmRemove = async () => {
    if (!connected || !publicKey) return;
    setBusy("remove-confirm");
    setError(null);
    try {
      // Rebuild so the transaction carries a fresh blockhash, then sign+send.
      const built = (await postJson("/api/liquidity/remove", {
        userPubkey: publicKey.toBase58(),
        poolId: record.poolId,
        lpPercent,
        slippagePct: removeSlippage,
      })) as { txBase64?: string };
      if (typeof built.txBase64 !== "string") throw new Error("build returned no transaction");
      const sig = await sendBuiltTx(built.txBase64);
      await waitForConfirmed(sig);
      setPreview(null);
      setDone({ op: "remove", signature: sig });
    } catch (err) {
      setError(classifyCloneError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-edge2 bg-panel p-6 shadow-[0_30px_90px_-20px_rgb(0_0_0/0.9)]">
        {done ? (
          <>
            <h3 className="font-mono text-base font-bold uppercase tracking-[0.1em] text-paper">
              Liquidity {done.op === "add" ? "added" : "removed"} — confirmed
            </h3>
            <p className="break-all text-sm text-fog">
              tx:{" "}
              <a className={linkClass} href={solscanTxUrl(done.signature)} target="_blank" rel="noopener noreferrer">
                {done.signature}
              </a>
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className={primaryBtn}>
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="font-mono text-base font-bold uppercase tracking-[0.1em] text-paper">
              Manage liquidity — {record.name || record.symbol}
            </h3>
            <div className="inline-flex rounded-lg border border-edge bg-raise/50 p-1 text-xs">
              {(["add", "remove"] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setError(null);
                    setPreview(null);
                  }}
                  className={
                    tab === t
                      ? "rounded-md bg-accent px-4 py-1.5 font-mono font-bold uppercase tracking-[0.1em] text-ink"
                      : "rounded-md px-4 py-1.5 font-mono uppercase tracking-[0.1em] text-fog transition-colors hover:text-paper"
                  }
                >
                  {t === "add" ? "Add" : "Remove"}
                </button>
              ))}
            </div>

            {tab === "add" ? (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-fog">
                  The other side is computed at the current pool ratio, capped by your slippage
                  tolerance. New LP tokens go to your wallet.
                </p>
                <label className="block text-sm text-fog">
                  Side
                  <select
                    className={inputClass}
                    value={side}
                    onChange={(e) => setSide(e.target.value as "sol" | "token")}
                  >
                    <option value="sol">SOL</option>
                    <option value="token">{record.symbol || "Token"}</option>
                  </select>
                </label>
                <label className="block text-sm text-fog">
                  Amount
                  <input
                    className={inputClass}
                    value={amount}
                    placeholder="e.g. 0.5"
                    inputMode="decimal"
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label className="block text-sm text-fog">
                  Slippage % (default 1)
                  <input
                    className={inputClass}
                    value={addSlippage}
                    inputMode="decimal"
                    onChange={(e) => setAddSlippage(e.target.value)}
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} disabled={busy !== null} className={ghostBtn}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitAdd()}
                    disabled={busy !== null || !connected}
                    className={primaryBtn}
                  >
                    {busy === "add" ? "Signing & sending…" : connected ? "Add liquidity" : "Connect wallet"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-fog">
                  Burns your LP and returns your share of the pool. Preview first, then confirm —
                  nothing is signed until you confirm.
                </p>
                <label className="block text-sm text-fog">
                  % of your LP to remove
                  <input
                    className={inputClass}
                    value={lpPercent}
                    inputMode="decimal"
                    onChange={(e) => {
                      setLpPercent(e.target.value);
                      setPreview(null);
                    }}
                  />
                </label>
                <div className="flex gap-2">
                  {["25", "50", "75", "100"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setLpPercent(p);
                        setPreview(null);
                      }}
                      className={
                        lpPercent === p
                          ? "rounded-md border border-accent-dim bg-accent/10 px-2.5 py-1 font-mono text-xs text-accent"
                          : "rounded-md border border-edge2 px-2.5 py-1 font-mono text-xs text-fog transition-colors hover:text-paper"
                      }
                    >
                      {p}%
                    </button>
                  ))}
                </div>
                <label className="block text-sm text-fog">
                  Slippage % (default 5)
                  <input
                    className={inputClass}
                    value={removeSlippage}
                    inputMode="decimal"
                    onChange={(e) => setRemoveSlippage(e.target.value)}
                  />
                </label>
                {preview && (
                  <div className="rounded-lg border border-edge bg-raise/50 px-3.5 py-2.5 text-sm leading-relaxed text-paper">
                    <p>
                      You will burn <span className="font-mono">{preview.lpAmount}</span> LP and
                      receive ≈ <strong className="font-mono text-accent">{preview.estSolOut} SOL</strong> +{" "}
                      <strong className="font-mono text-accent">
                        {preview.estTokenOut} {record.symbol}
                      </strong>{" "}
                      (before slippage).
                    </p>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} disabled={busy !== null} className={ghostBtn}>
                    Cancel
                  </button>
                  {preview ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        disabled={busy !== null}
                        className={ghostBtn}
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmRemove()}
                        disabled={busy !== null || !connected}
                        className="rounded-lg bg-danger px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.1em] text-ink transition hover:brightness-110 disabled:opacity-40"
                      >
                        {busy === "remove-confirm" ? "Signing & sending…" : "Confirm & remove"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void previewRemove()}
                      disabled={busy !== null || !connected}
                      className={primaryBtn}
                    >
                      {busy === "remove-preview" ? "Previewing…" : "Preview removal"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-danger/35 bg-danger/5 px-3.5 py-2.5 text-xs leading-relaxed text-danger"
              >
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}