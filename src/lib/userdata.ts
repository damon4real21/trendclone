import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export interface CloneRecord {
  wallet: string;
  mint: string;
  name: string;
  symbol: string;
  poolId: string;
  sourceMint: string;
  txIds: string[];
  creationDate: string;
  isMigrated: boolean;
  /** Initial pool deposit recorded at launch (optional — older records lack
   * these, and the liquidity panel degrades gracefully without them). */
  pooledSol?: number;
  pooledTokens?: number;
}

const DATA_FILE = resolve(/*turbopackIgnore: true*/ process.cwd(), "data", "user-data.ndjson");
const MAX_RECORDS = 500;

let writeQueue: Promise<void> = Promise.resolve();

export async function appendCloneRecord(record: CloneRecord): Promise<void> {
  const line = `${JSON.stringify(record)}\n`;
  writeQueue = writeQueue.then(async () => {
    await mkdir(dirname(DATA_FILE), { recursive: true });
    await appendFile(/*turbopackIgnore: true*/ DATA_FILE, line, "utf8");
  });
  return writeQueue;
}

export async function listCloneRecords(wallet?: string): Promise<CloneRecord[]> {
  let raw: string;
  try {
    raw = await readFile(/*turbopackIgnore: true*/ DATA_FILE, "utf8");
  } catch {
    return [];
  }
  const records: CloneRecord[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as CloneRecord;
      if (
        parsed &&
        typeof parsed.wallet === "string" &&
        typeof parsed.mint === "string" &&
        typeof parsed.poolId === "string"
      ) {
        records.push(parsed);
      }
    } catch {
      // skip corrupt lines
    }
  }
  const filtered = wallet ? records.filter((r) => r.wallet === wallet) : records;
  return filtered.slice(-MAX_RECORDS).reverse();
}