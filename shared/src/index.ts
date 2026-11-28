/**
 * Cliente TypeScript de Caja Viva, generado a partir del IDL de Anchor.
 * Lo usan /web (Solana Pay), /backend (agente) y /mobile (MWA).
 */
import { AnchorProvider, BN, Program, type Provider, type Wallet } from "@anchor-lang/core";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import idlJson from "./idl/caja_viva.json";
import type { CajaViva } from "./idl/caja_viva";

export type { CajaViva };
export const IDL = idlJson as unknown as CajaViva;
export const PROGRAM_ID = new PublicKey(IDL.address);
export const USDC_DECIMALS = 6;
export { BN };

// ------------------------------------------------------------------ dinero

/** Tipo de cambio fijo y configurable (pesos por 1 USDC). */
export function mxnPerUsdc(): number {
  const env =
    (typeof process !== "undefined" &&
      (process.env?.MXN_PER_USDC ||
        process.env?.NEXT_PUBLIC_MXN_PER_USDC ||
        process.env?.EXPO_PUBLIC_MXN_PER_USDC)) ||
    "18";
  const n = Number(env);
  return Number.isFinite(n) && n > 0 ? n : 18;
}

/** Pesos → unidades base de USDC (6 decimales). */
export function pesosToBase(pesos: number, rate = mxnPerUsdc()): BN {
  return new BN(Math.round((pesos / rate) * 10 ** USDC_DECIMALS));
}

/** Unidades base de USDC → pesos (redondeado a centavos). */
export function baseToPesos(base: BN | number | bigint | string, rate = mxnPerUsdc()): number {
  const n = Number(base.toString()) / 10 ** USDC_DECIMALS;
  return Math.round(n * rate * 100) / 100;
}

export function baseToUsdc(base: BN | number | bigint | string): number {
  return Number(base.toString()) / 10 ** USDC_DECIMALS;
}

export function formatPesos(p: number): string {
  return `$${p.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

// ------------------------------------------------------------------ PDAs

export function storePda(owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("store"), owner.toBuffer()], PROGRAM_ID)[0];
}

export function customerPda(store: PublicKey, wallet: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("customer"), store.toBuffer(), wallet.toBuffer()],
    PROGRAM_ID
  )[0];
}

export function reputationPda(wallet: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("rep"), wallet.toBuffer()], PROGRAM_ID)[0];
}

// ------------------------------------------------------------------ programa

class ReadonlyWallet implements Wallet {
  payer = Keypair.generate();
  constructor(public publicKey: PublicKey = PublicKey.default) {}
  async signTransaction<T>(): Promise<T> {
    throw new Error("wallet de solo lectura");
  }
  async signAllTransactions<T>(): Promise<T[]> {
    throw new Error("wallet de solo lectura");
  }
}

/** Programa sin firmante: sirve para leer cuentas y construir instrucciones. */
export function getProgram(connection: Connection, wallet?: Wallet): Program<CajaViva> {
  const provider: Provider = new AnchorProvider(connection, wallet ?? new ReadonlyWallet(), {
    commitment: "confirmed",
  });
  return new Program<CajaViva>(IDL, provider);
}

export type StoreAccount = Awaited<ReturnType<Program<CajaViva>["account"]["store"]["fetch"]>>;
export type CustomerAccount = Awaited<ReturnType<Program<CajaViva>["account"]["customer"]["fetch"]>>;
export type ReputationAccount = Awaited<ReturnType<Program<CajaViva>["account"]["reputation"]["fetch"]>>;

export async function fetchStore(program: Program<CajaViva>, store: PublicKey) {
  return program.account.store.fetchNullable(store);
}

/** Todos los clientes de fiado de una tienda (filtra por Customer.store en offset 8). */
export async function fetchCustomers(program: Program<CajaViva>, store: PublicKey) {
  const rows = await program.account.customer.all([{ memcmp: { offset: 8, bytes: store.toBase58() } }]);
  return rows.map((r) => ({ address: r.publicKey, ...r.account }));
}

export async function fetchReputation(program: Program<CajaViva>, wallet: PublicKey) {
  return program.account.reputation.fetchNullable(reputationPda(wallet));
}

// ------------------------------------------------------------------ instrucciones

export async function paySaleIx(
  program: Program<CajaViva>,
  args: { store: PublicKey; payer: PublicKey; amount: BN; reference?: PublicKey }
): Promise<TransactionInstruction> {
  const s = await program.account.store.fetch(args.store);
  const builder = program.methods.paySale(args.amount).accountsPartial({
    payer: args.payer,
    store: args.store,
    mint: s.mint,
    payerAta: getAssociatedTokenAddressSync(s.mint, args.payer),
    ownerAta: getAssociatedTokenAddressSync(s.mint, s.owner),
    storeOwner: s.owner,
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  });
  if (args.reference) {
    builder.remainingAccounts([{ pubkey: args.reference, isSigner: false, isWritable: false }]);
  }
  return builder.instruction();
}

export async function payFiadoIx(
  program: Program<CajaViva>,
  args: { store: PublicKey; payer: PublicKey; amount: BN; reference?: PublicKey }
): Promise<TransactionInstruction> {
  const s = await program.account.store.fetch(args.store);
  const builder = program.methods.payFiado(args.amount).accountsPartial({
    payer: args.payer,
    store: args.store,
    customer: customerPda(args.store, args.payer),
    reputation: reputationPda(args.payer),
    mint: s.mint,
    payerAta: getAssociatedTokenAddressSync(s.mint, args.payer),
    ownerAta: getAssociatedTokenAddressSync(s.mint, s.owner),
    storeOwner: s.owner,
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  });
  if (args.reference) {
    builder.remainingAccounts([{ pubkey: args.reference, isSigner: false, isWritable: false }]);
  }
  return builder.instruction();
}

export async function initStoreIx(
  program: Program<CajaViva>,
  args: { owner: PublicKey; mint: PublicKey; agentDailyCap: BN }
) {
  return program.methods
    .initStore(args.agentDailyCap)
    .accountsPartial({ owner: args.owner, store: storePda(args.owner), mint: args.mint })
    .instruction();
}

export async function setAgentIx(
  program: Program<CajaViva>,
  args: { owner: PublicKey; agent: PublicKey; agentDailyCap: BN }
) {
  return program.methods
    .setAgent(args.agent, args.agentDailyCap)
    .accountsPartial({ owner: args.owner, store: storePda(args.owner) })
    .instruction();
}

export async function addCustomerIx(
  program: Program<CajaViva>,
  args: { owner: PublicKey; customerWallet: PublicKey; name: string; limit: BN }
) {
  const store = storePda(args.owner);
  return program.methods
    .addCustomer(args.name, args.limit)
    .accountsPartial({
      owner: args.owner,
      store,
      customerWallet: args.customerWallet,
      customer: customerPda(store, args.customerWallet),
      reputation: reputationPda(args.customerWallet),
    })
    .instruction();
}

export async function addFiadoIx(
  program: Program<CajaViva>,
  args: { authority: PublicKey; store: PublicKey; customerWallet: PublicKey; amount: BN; dueDays: number }
) {
  return program.methods
    .addFiado(args.amount, args.dueDays)
    .accountsPartial({
      authority: args.authority,
      store: args.store,
      customer: customerPda(args.store, args.customerWallet),
    })
    .instruction();
}

// ------------------------------------------------------------------ eventos y errores

export type SaleEvent = { store: PublicKey; payer: PublicKey; amount: BN };
export type FiadoEvent = {
  store: PublicKey;
  customer: PublicKey;
  amount: BN;
  owed: BN;
  dueTs: BN;
  byAgent: boolean;
};
export type RepaidEvent = { store: PublicKey; customer: PublicKey; amount: BN; onTime: boolean };

export const ERROR_MESSAGES: Record<string, string> = {
  OverLimit: "Ese fiado rebasa el límite del cliente.",
  OverAgentCap: "Ya llegué a mi tope de fiado de hoy; apúntalo tú desde la app.",
  Unauthorized: "No tengo permiso para hacer eso en esta tienda.",
  ZeroAmount: "El monto tiene que ser mayor a cero.",
  Overpay: "El abono es mayor que la deuda.",
  NameTooLong: "El nombre es muy largo (máximo 32 letras).",
};

/** Extrae el código de error de Anchor (OverLimit, OverAgentCap, …) de un error cualquiera. */
export function anchorErrorCode(e: unknown): string | null {
  const any = e as any;
  const direct = any?.error?.errorCode?.code;
  if (direct) return direct;
  const text = [any?.message, ...(any?.logs ?? any?.transactionLogs ?? [])].join("\n");
  for (const code of Object.keys(ERROR_MESSAGES)) if (text.includes(code)) return code;
  const m = text.match(/custom program error: (0x[0-9a-f]+)/i);
  if (m) {
    const num = parseInt(m[1], 16);
    const err = (IDL as any).errors?.find((x: any) => x.code === num);
    if (err) return err.name.charAt(0).toUpperCase() + err.name.slice(1);
  }
  return null;
}
