import { Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { getProgram } from "@caja-viva/shared";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER || "devnet";
export const MXN_PER_USDC = Number(process.env.NEXT_PUBLIC_MXN_PER_USDC || 18);
export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8080";

export function connection() {
  return new Connection(RPC_URL, "confirmed");
}

export function program() {
  return getProgram(connection());
}

export function baseUrl(req?: Request): string {
  if (process.env.NEXT_PUBLIC_BASE_URL) return process.env.NEXT_PUBLIC_BASE_URL;
  if (req) {
    const u = new URL(req.url);
    const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}

export function parseKey(v: string | null | undefined, name: string): PublicKey {
  if (!v) throw new HttpError(400, `Falta el parámetro ${name}`);
  try {
    return new PublicKey(v);
  } catch {
    throw new HttpError(400, `${name} no es una llave pública válida`);
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Arma una transacción sin firmar con el `account` del cliente como fee payer y la serializa en base64. */
export async function serializeForWallet(account: PublicKey, ixs: TransactionInstruction[]) {
  const conn = connection();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: account, blockhash, lastValidBlockHeight });
  tx.add(...ixs);
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Accept-Encoding",
};

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: CORS });
}

export function handleError(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: e instanceof Error ? e.message : "Error interno" }, 500);
}

/** Lee `account` del body de Solana Pay (JSON o form). */
export async function readAccount(req: Request): Promise<PublicKey> {
  let account: string | undefined;
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    account = (await req.json().catch(() => ({})))?.account;
  } else {
    const text = await req.text();
    try {
      account = JSON.parse(text)?.account;
    } catch {
      account = new URLSearchParams(text).get("account") ?? undefined;
    }
  }
  return parseKey(account, "account");
}

/** Monto en USDC (decimal, convención de Solana Pay) → unidades base. */
export function parseUsdcAmount(v: string | null): bigint {
  if (!v) throw new HttpError(400, "Falta el parámetro amount");
  if (!/^\d+(\.\d{1,6})?$/.test(v)) throw new HttpError(400, "amount inválido");
  const [ent, dec = ""] = v.split(".");
  const base = BigInt(ent) * 1_000_000n + BigInt((dec + "000000").slice(0, 6));
  if (base <= 0n) throw new HttpError(400, "amount debe ser mayor a cero");
  return base;
}
