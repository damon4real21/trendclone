"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";

type PhantomProvider = { isPhantom?: boolean };

// The wallet-adapter-phantom package only treats the extension as "Installed"
// when window.isPhantomInstalled or window.phantom/window.solana exposes
// isPhantom. When that detection fails, its UI falls back to redirecting to
// phantom.app — confusing. This banner tells the user exactly what to check
// instead of letting them hit the redirect blindly.
function detectPhantom(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as Window & {
    phantom?: { solana?: PhantomProvider };
    solana?: PhantomProvider;
    isPhantomInstalled?: boolean;
  };
  return Boolean(w.isPhantomInstalled || w.phantom?.solana?.isPhantom || w.solana?.isPhantom);
}

export function PhantomHint() {
  const { connected } = useWallet();
  const [notDetected, setNotDetected] = useState(false);

  useEffect(() => {
    if (connected) return;
    let stopped = false;
    let tries = 0;
    const check = () => {
      if (stopped) return;
      if (detectPhantom()) {
        setNotDetected(false);
        return;
      }
      tries += 1;
      if (tries < 20) {
        setTimeout(check, 750); // ~15s of polling (extensions inject late)
      } else {
        setNotDetected(true);
      }
    };
    check();
    return () => {
      stopped = true;
    };
  }, [connected]);

  if (connected || !notDetected) return null;

  return (
    <div
      role="alert"
      className="rounded-xl border border-warn/35 bg-warn/5 px-4 py-3 text-sm leading-relaxed text-warn"
    >
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
        Phantom not detected
      </p>
      <p className="mt-1 text-paper/80">
        The Phantom extension was not detected in this browser — connecting would redirect to
        phantom.app instead of your extension.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-paper/70">
        <li>
          Install Phantom for Brave (Brave/Chrome Web Store), then fully reload http://localhost:3000.
        </li>
        <li>
          Brave: click the puzzle-piece icon → Phantom → make sure it is enabled for this site
          (and for Incognito if you use it).
        </li>
        <li>
          Open the app in the same browser + machine where Phantom is installed — a different
          device or a network-IP URL from a machine without the extension causes the redirect.
        </li>
      </ul>
    </div>
  );
}