import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

// SPL Token Metadata program (metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s).
// createMetadataAccountV3 uses the legacy borsh enum encoding: a single u8
// instruction discriminator (33), NOT an 8-byte anchor sha256 discriminator.
// Account order and borsh layout below were extracted verbatim from the
// moontokens.io production bundle (REA analysis, 2026-12-19):
//   keys: [metadata(w), mint(r), mintAuthority(signer,r), payer(signer,w),
//          updateAuthority(r, non-signer), systemProgram(r)]  (rent optional)
//   data: u8(33) + CreateMetadataAccountArgsV3 {
//     data: DataV2 { name, symbol, uri (u32-len prefixed utf8),
//                    sellerFeeBasisPoints u16, creators/collection/uses Option(None) },
//     isMutable: bool, collectionDetails: Option(None) }
export const METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export const CREATE_METADATA_ACCOUNT_V3_DISCRIMINATOR = 33;

export function getMetadataAccountKey(mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    METADATA_PROGRAM_ID
  )[0];
}

function utf8String(value: string): Buffer {
  const bytes = Buffer.from(value, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(bytes.length);
  return Buffer.concat([len, bytes]);
}

function u16le(value: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(value);
  return b;
}

export interface CreateMetadataInput {
  metadata: PublicKey;
  mint: PublicKey;
  mintAuthority: PublicKey;
  payer: PublicKey;
  updateAuthority: PublicKey;
  name: string;
  symbol: string;
  uri: string;
}

export function createCreateMetadataAccountV3Instruction(input: CreateMetadataInput): TransactionInstruction {
  const { metadata, mint, mintAuthority, payer, updateAuthority, name, symbol, uri } = input;

  const data = Buffer.concat([
    Buffer.from([CREATE_METADATA_ACCOUNT_V3_DISCRIMINATOR]),
    utf8String(name),
    utf8String(symbol),
    utf8String(uri),
    u16le(0), // sellerFeeBasisPoints
    Buffer.from([0]), // creators: None
    Buffer.from([0]), // collection: None
    Buffer.from([0]), // uses: None
    Buffer.from([0]), // isMutable: false
    Buffer.from([0]), // collectionDetails: None
  ]);

  return new TransactionInstruction({
    programId: METADATA_PROGRAM_ID,
    keys: [
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: mintAuthority, isSigner: true, isWritable: false },
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: updateAuthority, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}