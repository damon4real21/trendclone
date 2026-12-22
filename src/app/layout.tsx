import type { Metadata } from "next";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { WalletContext } from "@/lib/wallet/provider";

export const metadata: Metadata = {
  title: "TrendClone",
  description:
    "Mainnet-only Solana launchpad — clone live trending pump.fun tokens straight onto Raydium CPMM pools. No bonding curve.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <WalletContext>{children}</WalletContext>
      </body>
    </html>
  );
}