import cron from "node-cron";
import { baseToPesos } from "@caja-viva/shared";
import { program } from "./solana.js";
import { broadcast } from "./events.js";
import { config } from "./config.js";

const avisados = new Map<string, number>(); // customer PDA -> due_ts ya avisado

/** Busca Customer con owed > 0 y due_ts vencido y le sugiere a la app de esa tienda mandar recordatorio. */
export async function revisarVencidos() {
  const now = Math.floor(Date.now() / 1000);
  const all = await program.account.customer.all();
  let n = 0;
  for (const { publicKey, account: c } of all) {
    const due = c.dueTs.toNumber();
    if (c.owed.isZero() || due === 0 || due > now) continue;
    if (avisados.get(publicKey.toBase58()) === due) continue;
    avisados.set(publicKey.toBase58(), due);
    n++;
    broadcast(c.store.toBase58(), {
      tipo: "SugerenciaRecordatorio",
      store: c.store.toBase58(),
      cliente: c.name,
      wallet: c.wallet.toBase58(),
      debe: baseToPesos(c.owed, config.mxnPerUsdc),
      vencioHaceDias: Math.floor((now - due) / 86_400),
      texto: `${c.name} ya se pasó de la fecha. ¿Le mando un recordatorio con tu voz?`,
    });
  }
  return n;
}

export function startCron() {
  cron.schedule("*/5 * * * *", () => {
    revisarVencidos().catch((e) => console.warn("cron vencidos:", e.message));
  });
}
