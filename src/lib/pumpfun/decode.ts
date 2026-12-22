import { PublicKey } from "@solana/web3.js";
import {
  BONDING_CURVE_ACCOUNT_SIZE,
  BONDING_CURVE_OFFSETS,
  CREATE_EVENT_DISCRIMINATOR,
  PROGRAM_LOG_DATA_PREFIX,
} from "./constants";

export interface CreateEventFields {
  name: string;
  symbol: string;
  uri: string;
  mint: PublicKey;
  bondingCurve: PublicKey;
  user: PublicKey;
  creator: PublicKey;
  timestamp: bigint;
  virtualTokenReserves: bigint;
  virtualSolReserves: bigint;
  realTokenReserves: bigint;
  tokenTotalSupply: bigint;
  tokenProgram: PublicKey;
  isMayhemMode: boolean;
  isCashbackEnabled: boolean;
  quoteMint: PublicKey;
  virtualQuoteReserves: bigint;
  creatorFeeBps: bigint;
  isHolderReward: boolean;
  depth: number;
}

export interface BondingCurveState {
  virtualTokenReserves: bigint;
  virtualQuoteReserves: bigint;
  realTokenReserves: bigint;
  realQuoteReserves: bigint;
  tokenTotalSupply: bigint;
  complete: boolean;
  creator: PublicKey;
  quoteMint: PublicKey;
}

class BorshReader {
  private offset = 0;

  constructor(private readonly buf: Buffer) {}

  u64(): bigint {
    const value = this.buf.readBigUInt64LE(this.offset);
    this.offset += 8;
    return value;
  }

  i64(): bigint {
    return BigInt.asIntN(64, this.u64());
  }

  u8(): number {
    const value = this.buf[this.offset];
    this.offset += 1;
    return value;
  }

  bool(): boolean {
    return this.u8() === 1;
  }

  pubkey(): PublicKey {
    const value = new PublicKey(this.buf.subarray(this.offset, this.offset + 32));
    this.offset += 32;
    return value;
  }

  str(): string {
    const len = this.buf.readUInt32LE(this.offset);
    this.offset += 4;
    const value = this.buf.subarray(this.offset, this.offset + len).toString("utf8");
    this.offset += len;
    return value;
  }
}

export function decodeCreateEvent(body: Buffer): CreateEventFields | null {
  try {
    const r = new BorshReader(body);
    return {
      name: r.str(),
      symbol: r.str(),
      uri: r.str(),
      mint: r.pubkey(),
      bondingCurve: r.pubkey(),
      user: r.pubkey(),
      creator: r.pubkey(),
      timestamp: r.i64(),
      virtualTokenReserves: r.u64(),
      virtualSolReserves: r.u64(),
      realTokenReserves: r.u64(),
      tokenTotalSupply: r.u64(),
      tokenProgram: r.pubkey(),
      isMayhemMode: r.bool(),
      isCashbackEnabled: r.bool(),
      quoteMint: r.pubkey(),
      virtualQuoteReserves: r.u64(),
      creatorFeeBps: r.u64(),
      isHolderReward: r.bool(),
      depth: r.u8(),
    };
  } catch {
    return null;
  }
}

export function parseCreateEventLog(log: string): CreateEventFields | null {
  if (!log.startsWith(PROGRAM_LOG_DATA_PREFIX)) return null;
  const payload = log.slice(PROGRAM_LOG_DATA_PREFIX.length).trim();
  if (!payload) return null;
  const buf = Buffer.from(payload, "base64");
  if (buf.length < 9) return null;
  for (let i = 0; i < 8; i += 1) {
    if (buf[i] !== CREATE_EVENT_DISCRIMINATOR[i]) return null;
  }
  return decodeCreateEvent(buf.subarray(8));
}

export function decodeBondingCurve(data: Buffer): BondingCurveState | null {
  if (data.length < BONDING_CURVE_ACCOUNT_SIZE) return null;
  const o = BONDING_CURVE_OFFSETS;
  try {
    return {
      virtualTokenReserves: data.readBigUInt64LE(o.virtualTokenReserves),
      virtualQuoteReserves: data.readBigUInt64LE(o.virtualQuoteReserves),
      realTokenReserves: data.readBigUInt64LE(o.realTokenReserves),
      realQuoteReserves: data.readBigUInt64LE(o.realQuoteReserves),
      tokenTotalSupply: data.readBigUInt64LE(o.tokenTotalSupply),
      complete: data[o.complete] === 1,
      creator: new PublicKey(data.subarray(o.creator, o.creator + 32)),
      quoteMint: new PublicKey(data.subarray(o.quoteMint, o.quoteMint + 32)),
    };
  } catch {
    return null;
  }
}