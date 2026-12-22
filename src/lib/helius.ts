import { Connection } from "@solana/web3.js";
import { heliusHttpUrl } from "./cluster";

let connection: Connection | null = null;

export function getServerConnection(): Connection {
  if (!connection) {
    connection = new Connection(heliusHttpUrl(), "confirmed");
  }
  return connection;
}