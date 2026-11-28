import { EventParser, BorshCoder } from "@anchor-lang/core";
import type { WebSocket } from "@fastify/websocket";
import { IDL, PROGRAM_ID } from "@caja-viva/shared";
import { connection, pesos } from "./solana.js";

/** Sockets de la app agrupados por tienda (PDA Store en base58). */
const sockets = new Map<string, Set<WebSocket>>();

export function subscribe(store: string, ws: WebSocket) {
  if (!sockets.has(store)) sockets.set(store, new Set());
  sockets.get(store)!.add(ws);
  ws.on("close", () => sockets.get(store)?.delete(ws));
}

export function broadcast(store: string, msg: unknown) {
  const data = JSON.stringify(msg);
  for (const ws of sockets.get(store) ?? []) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

const seen = new Set<string>();

/** connection.onLogs(programId) + EventParser de Anchor → WebSocket de la tienda. */
export function startEventListener() {
  const parser = new EventParser(PROGRAM_ID, new BorshCoder(IDL as any));
  connection.onLogs(
    PROGRAM_ID,
    (logs) => {
      if (logs.err) return;
      for (const ev of parser.parseLogs(logs.logs)) {
        const id = `${logs.signature}:${ev.name}`;
        if (seen.has(id)) continue;
        seen.add(id);
        if (seen.size > 5000) seen.clear();

        const d: any = ev.data;
        const store = d.store?.toBase58?.();
        if (!store) continue;
        const name = ev.name.charAt(0).toUpperCase() + ev.name.slice(1); // saleEvent → SaleEvent
        const base = { signature: logs.signature, store };
        if (name === "SaleEvent") {
          broadcast(store, { tipo: "SaleEvent", ...base, payer: d.payer.toBase58(), montoPesos: pesos(d.amount) });
        } else if (name === "RepaidEvent") {
          broadcast(store, {
            tipo: "RepaidEvent",
            ...base,
            customer: d.customer.toBase58(),
            montoPesos: pesos(d.amount),
            aTiempo: d.onTime,
          });
        } else if (name === "FiadoEvent") {
          broadcast(store, {
            tipo: "FiadoEvent",
            ...base,
            customer: d.customer.toBase58(),
            montoPesos: pesos(d.amount),
            debe: pesos(d.owed),
            porAgente: d.byAgent,
          });
        }
      }
    },
    "confirmed"
  );
  console.log("Escuchando eventos del programa", PROGRAM_ID.toBase58());
}
