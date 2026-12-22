"use client";

import { useState } from "react";
import { VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import type { CloneRecord } from "@/lib/userdata";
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
  "mt-1 w-full rounded border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-800";
const linkClass = "text-blue-600 hover:underline dark:text-blue-400";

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
      setError("Connect Phantom first.");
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const previewRemove = async () => {
    if (!connected || !publicKey) {
      setError("Connect Phantom first.");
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
      setError(err instanceof Error ? err.message : String(err));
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900">
        {done ? (
          <>
            <h3 className="text-lg font-semibold">
              Liquidity {done.op === "add" ? "added" : "removed"} — confirmed
            </h3>
            <p className="break-all text-sm">
              tx:{" "}
              <a
                className={linkClass}
                href={solscanTxUrl(done.signature)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {done.signature}
              </a>
            </p>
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
            <h3 className="text-lg font-semibold">
              Manage liquidity — {record.name || record.symbol}
            </h3>
            <div className="flex gap-2 text-sm">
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
                      ? "rounded bg-black px-3 py-1 font-medium text-white dark:bg-white dark:text-black"
                      : "rounded border border-zinc-300 px-3 py-1 dark:border-zinc-700"
                  }
                >
                  {t === "add" ? "Add" : "Remove"}
                </button>
              ))}
            </div>

            {tab === "add" ? (
              <div className="space-y-3">
                <p className="text-sm text-zinc-500">
                  The other side is computed at the current pool ratio, capped by your slippage
                  tolerance. New LP tokens go to your wallet.
                </p>
                <label className="block text-sm">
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
                <label className="block text-sm">
                  Amount
                  <input
                    className={inputClass}
                    value={amount}
                    placeholder="e.g. 0.5"
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  Slippage % (default 1)
                  <input
                    className={inputClass}
                    value={addSlippage}
                    onChange={(e) => setAddSlippage(e.target.value)}
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={busy !== null}
                    className="rounded border border-zinc-300 px-4 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitAdd()}
                    disabled={busy !== null || !connected}
                    className="rounded bg-black px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-black"
                  >
                    {busy === "add" ? "Signing & sending…" : connected ? "Add liquidity" : "Connect wallet"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-zinc-500">
                  Burns your LP and returns your share of the pool. Preview first, then confirm —
                  nothing is signed until you confirm.
                </p>
                <label className="block text-sm">
                  % of your LP to remove
                  <input
                    className={inputClass}
                    value={lpPercent}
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
                      className="rounded border border-zinc-300 px-2 py-0.5 text-xs dark:border-zinc-700"
                    >
                      {p}%
                    </button>
                  ))}
                </div>
                <label className="block text-sm">
                  Slippage % (default 5)
                  <input
                    className={inputClass}
                    value={removeSlippage}
                    onChange={(e) => {
                      setRemoveSlippage(e.target.value);
                      setPreview(null);
                    }}
                  />
                </label>
                {preview && (
                  <div className="rounded border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800">
                    <p>
                      You will burn {preview.lpAmount} LP and receive ≈{" "}
                      <strong>{preview.estSolOut} SOL</strong> + <strong>{preview.estTokenOut}{" "}
                      {record.symbol}</strong> (before slippage).
                    </p>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={busy !== null}
                    className="rounded border border-zinc-300 px-4 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700"
                  >
                    Cancel
                  </button>
                  {preview ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        disabled={busy !== null}
                        className="rounded border border-zinc-300 px-4 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmRemove()}
                        disabled={busy !== null || !connected}
                        className="rounded bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {busy === "remove-confirm" ? "Signing & sending…" : "Confirm & remove"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void previewRemove()}
                      disabled={busy !== null || !connected}
                      className="rounded bg-black px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-black"
                    >
                      {busy === "remove-preview" ? "Previewing…" : "Preview removal"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}