import { BACKEND_URL } from "./config";

export type Cliente = {
  nombre: string;
  wallet: string;
  debe: number;
  limite: number;
  vence: number;
  vencido: boolean;
  reputacion: { aTiempo: number; tarde: number; tiendas: number };
};

export type Snapshot = {
  store: string;
  owner: string;
  agent: string;
  ventasHoy: number;
  ventasTotales: number;
  fiadoPendiente: number;
  topeAgente: number;
  fiadoAgenteHoy: number;
  clientes: Cliente[];
};

export type Accion =
  | { tipo: "cobro"; url: string; montoPesos: number; montoUsdc: number; reference: string }
  | { tipo: "confirmar"; resumen: string }
  | { tipo: "fiado_apuntado"; cliente: string; montoPesos: number; signature: string }
  | { tipo: "fiado_rechazado"; cliente: string; motivo: string }
  | { tipo: "recordatorio"; cliente: string; link: string; whatsapp: string; audioUrl: string | null; via: string }
  | { tipo: "corte"; resumen: Record<string, any> }
  | { tipo: "cancelado" }
  | null;

export type VozRespuesta = { transcripcion: string; texto: string; audioUrl: string | null; accion: Accion };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as any).error ?? `Error ${res.status}`);
  return body as T;
}

export async function enviarVoz(store: string, uri: string): Promise<VozRespuesta> {
  const form = new FormData();
  form.append("store", store);
  form.append("audio", { uri, name: "voz.m4a", type: "audio/mp4" } as any);
  return json(await fetch(`${BACKEND_URL}/voz`, { method: "POST", body: form }));
}

export async function enviarTexto(store: string, texto: string): Promise<VozRespuesta> {
  return json(
    await fetch(`${BACKEND_URL}/texto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ store, texto }),
    })
  );
}

export async function getTienda(store: string): Promise<Snapshot> {
  return json(await fetch(`${BACKEND_URL}/tienda/${store}`));
}

export async function mandarRecordatorio(store: string, wallet: string) {
  return json<{ cliente: string; link: string; whatsapp: string; audioUrl: string | null; via: string }>(
    await fetch(`${BACKEND_URL}/recordatorio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ store, wallet }),
    })
  );
}

export type EventoTienda =
  | { tipo: "SaleEvent"; montoPesos: number; payer: string; signature: string }
  | { tipo: "RepaidEvent"; montoPesos: number; customer: string; aTiempo: boolean; signature: string }
  | { tipo: "FiadoEvent"; montoPesos: number; customer: string; debe: number }
  | { tipo: "SugerenciaRecordatorio"; cliente: string; wallet: string; debe: number; texto: string }
  | { tipo: "hola" };

/** WebSocket con reconexión automática. */
export function escucharTienda(store: string, onEvent: (e: EventoTienda) => void) {
  let ws: WebSocket | null = null;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    ws = new WebSocket(`${BACKEND_URL.replace(/^http/, "ws")}/ws?store=${store}`);
    ws.onmessage = (m) => {
      try {
        onEvent(JSON.parse(String(m.data)));
      } catch {}
    };
    ws.onclose = () => {
      if (!closed) timer = setTimeout(open, 2000);
    };
  };
  open();
  return () => {
    closed = true;
    clearTimeout(timer);
    ws?.close();
  };
}
