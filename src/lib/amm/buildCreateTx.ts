import {
  AuthorityType,
  MINT_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMintInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { getServerConnection } from "../helius";
import { createCreateMetadataAccountV3Instruction, getMetadataAccountKey } from "./metadata";

export interface BuildCreateTxInput {
  userPubkey: PublicKey;
  mintPubkey: PublicKey;
  name: string;
  symbol: string;
  uri: string;
}

export interface BuildCreateTxResult {
  txBase64: string;
  mint: string;
  tokenAccount: string;
  metadataAccount: string;
}

export const NAME_MAX = 32;
export const SYMBOL_MAX = 10;
export const URI_MAX = 200;
export const TOKEN_DECIMALS = 6;
// 1 billion tokens at 6 decimals — the pump.fun convention (1e15 base units).
export const TOTAL_SUPPLY_BASE_UNITS = 1_000_000_000_000_000n;

// moontokens structure (REA-verified 2026-12-19): one legacy transaction that
// creates the mint, seeds the full supply to the creator, attaches immutable
// SPL metadata, then renounces freeze + mint authority. No bonding curve, no
// LaunchLab, no platform fee.
export async function buildCreateTx(input: BuildCreateTxInput): Promise<BuildCreateTxResult> {
  const { userPubkey, mintPubkey, name, symbol, uri } = input;
  if (!name || name.length > NAME_MAX) {
    throw new Error(`name must be 1-${NAME_MAX} characters`);
  }
  if (!symbol || symbol.length > SYMBOL_MAX) {
    throw new Error(`symbol must be 1-${SYMBOL_MAX} characters`);
  }
  if (!uri || uri.length > URI_MAX) {
    throw new Error(`uri must be 1-${URI_MAX} characters`);
  }

  const connection = getServerConnection();
  const tokenAccount = getAssociatedTokenAddressSync(mintPubkey, userPubkey, false, TOKEN_PROGRAM_ID);
  const metadataAccount = getMetadataAccountKey(mintPubkey);
  const mintRent = await connection.getMinimumBalanceForRentExemption(MINT_SIZE, "confirmed");

  const tx = new Transaction();
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }));
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 375_000 }));
  tx.add(
    SystemProgram.createAccount({
      fromPubkey: userPubkey,
      newAccountPubkey: mintPubkey,
      space: MINT_SIZE,
      lamports: mintRent,
      programId: TOKEN_PROGRAM_ID,
    })
  );
  tx.add(
    createInitializeMintInstruction(mintPubkey, TOKEN_DECIMALS, userPubkey, userPubkey, TOKEN_PROGRAM_ID)
  );
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      userPubkey,
      tokenAccount,
      userPubkey,
      mintPubkey,
      TOKEN_PROGRAM_ID
    )
  );
  tx.add(
    createMintToInstruction(
      mintPubkey,
      tokenAccount,
      userPubkey,
      TOTAL_SUPPLY_BASE_UNITS,
      [],
      TOKEN_PROGRAM_ID
    )
  );
  tx.add(
    createCreateMetadataAccountV3Instruction({
      metadata: metadataAccount,
      mint: mintPubkey,
      mintAuthority: userPubkey,
      payer: userPubkey,
      updateAuthority: userPubkey,
      name,
      symbol,
      uri,
    })
  );
  tx.add(
    createSetAuthorityInstruction(
      mintPubkey,
      userPubkey,
      AuthorityType.FreezeAccount,
      null,
      [],
      TOKEN_PROGRAM_ID
    )
  );
  tx.add(
    createSetAuthorityInstruction(mintPubkey, userPubkey, AuthorityType.MintTokens, null, [], TOKEN_PROGRAM_ID)
  );

  const { blockhash } = await connection.getLatestBlockhash("finalized");

  // V0 (VersionedTransaction): serializes WITHOUT signatures, so the server can
  // build it and the client signs afterwards. A legacy Transaction cannot be
  // serialized server-side — web3.js verifySignatures() throws on missing signer
  // signatures (mint keypair + wallet) until the client has signed.
  const message = new TransactionMessage({
    payerKey: userPubkey,
    recentBlockhash: blockhash,
    instructions: tx.instructions,
  });
  const v0 = new VersionedTransaction(message.compileToV0Message());

  return {
    txBase64: Buffer.from(v0.serialize()).toString("base64"),
    mint: mintPubkey.toBase58(),
    tokenAccount: tokenAccount.toBase58(),
    metadataAccount: metadataAccount.toBase58(),
  };
}