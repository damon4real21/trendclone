"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { useMemo, useState, type ReactNode } from "react";

function resolveEndpoint(): string {
  if (typeof window === "undefined") {
    return "http://localhost/api/rpc";
  }
  return `${window.location.origin}/api/rpc`;
}

export function WalletContext({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);
  const [endpoint] = useState(resolveEndpoint);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}