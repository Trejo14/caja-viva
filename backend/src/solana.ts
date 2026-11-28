import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import {
  BN,
  addFiadoIx,
  anchorErrorCode,
  baseToPesos,
  fetchCustomers,
  fetchReputation,
  getProgram,
  pesosToBase,
} from "@caja-viva/shared";
import { config } from "./config.js";

export const connection = new Connection(config.rpcUrl, "confirmed");
export const program = getProgram(connection);

function loadAgent(): Keypair | null {
  const s = config.agentSecret.trim();
  if (!s) return null;
  try {
    return s.startsWith("[")
      ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(s)))
      : Keypair.fromSecretKey(bs58.decode(s));
  } catch {
    console.warn("AGENT_SECRET_KEY inválida");
    return null;
  }
}
export const agent = loadAgent();

export const pesos = (base: BN | bigint | number | string) => baseToPesos(base, config.mxnPerUsdc);
export const toBase = (mxn: number) => pesosToBase(mxn, config.mxnPerUsdc);

export async function storeSnapshot(store: PublicKey) {
  const [s, customers] = await Promise.all([program.account.store.fetchNullable(store), fetchCustomers(program, store)]);
  if (!s) throw new Error("La tienda no existe on-chain");
  const now = Date.now() / 1000;
  const sameDay = now - s.dayStart.toNumber() < 86_400;
  const reps = await Promise.all(customers.map((c) => fetchReputation(program, c.wallet)));
  return {
    store: store.toBase58(),
    owner: s.owner.toBase58(),
    agent: s.agent.toBase58(),
    mint: s.mint.toBase58(),
    ventasHoy: sameDay ? pesos(s.salesToday) : 0,
    ventasTotales: pesos(s.totalSales),
    fiadoPendiente: pesos(s.fiadoOutstanding),
    topeAgente: pesos(s.agentDailyCap),
    fiadoAgenteHoy: sameDay ? pesos(s.agentFiadoToday) : 0,
    clientes: customers
      .map((c, i) => ({
        nombre: c.name,
        wallet: c.wallet.toBase58(),
        debe: pesos(c.owed),
        limite: pesos(c.limit),
        vence: c.dueTs.toNumber(),
        vencido: c.owed.gtn(0) && c.dueTs.toNumber() > 0 && c.dueTs.toNumber() < now,
        reputacion: reps[i]
          ? { aTiempo: reps[i]!.onTime, tarde: reps[i]!.late, tiendas: reps[i]!.stores }
          : { aTiempo: 0, tarde: 0, tiendas: 0 },
      }))
      .sort((a, b) => b.debe - a.debe),
  };
}
export type Snapshot = Awaited<ReturnType<typeof storeSnapshot>>;

/** Busca un cliente por nombre ("doña Rosa" ≈ "Doña Rosa", "rosa"). */
export function matchCustomer(snap: Snapshot, nombre: string) {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\b(dona|don|senora|senor|la|el|sra|sr)\b\.?/g, "")
      .trim();
  const q = norm(nombre);
  return (
    snap.clientes.find((c) => norm(c.nombre) === q) ??
    snap.clientes.find((c) => norm(c.nombre).includes(q) || q.includes(norm(c.nombre)))
  );
}

/** Firma add_fiado con la llave del agente. Regresa el motivo si el programa lo rechaza. */
export async function agentAddFiado(store: PublicKey, wallet: PublicKey, montoPesos: number, dias: number) {
  if (!agent) return { ok: false as const, motivo: "El agente no tiene llave configurada (AGENT_SECRET_KEY)." };
  try {
    const ix = await addFiadoIx(program, {
      authority: agent.publicKey,
      store,
      customerWallet: wallet,
      amount: toBase(montoPesos),
      dueDays: Math.max(0, Math.min(365, Math.round(dias))),
    });
    const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [agent], {
      commitment: "confirmed",
    });
    return { ok: true as const, signature: sig };
  } catch (e) {
    const code = anchorErrorCode(e);
    return { ok: false as const, code, motivo: code ?? (e instanceof Error ? e.message : String(e)) };
  }
}
