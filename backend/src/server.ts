import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import fastifyStatic from "@fastify/static";
import { PublicKey } from "@solana/web3.js";
import { config } from "./config.js";
import { AUDIO_DIR, speak, transcribe } from "./voice.js";
import { ejecutarRecordatorio, handleUtterance } from "./agent.js";
import { agent, storeSnapshot } from "./solana.js";
import { startEventListener, subscribe } from "./events.js";
import { revisarVencidos, startCron } from "./cron.js";
import { getPrecios } from "./prices.js";

const app = Fastify({ logger: { level: "info" }, bodyLimit: 15 * 1024 * 1024 });
await app.register(cors, { origin: true });
await app.register(multipart, { limits: { fileSize: 15 * 1024 * 1024 } });
await app.register(websocket);
await app.register(fastifyStatic, { root: AUDIO_DIR, prefix: "/audio/", decorateReply: false });

const storeOf = (s?: string) => {
  const v = s || config.demoStore;
  if (!v) throw Object.assign(new Error("Falta store"), { statusCode: 400 });
  return new PublicKey(v).toBase58();
};

app.get("/", async () => ({
  ok: true,
  servicio: "Caja Viva backend",
  agente: agent?.publicKey.toBase58() ?? null,
}));

/** Respuesta común de voz: texto → TTS → { texto, audioUrl, accion }. */
async function reply(store: string, transcript: string) {
  const { texto, accion } = await handleUtterance(store, transcript);
  const audio = await speak(texto, "asistente").catch((e) => {
    app.log.warn({ err: e?.message }, "TTS falló");
    return null;
  });
  return { transcripcion: transcript, texto, audioUrl: audio?.url ?? null, accion };
}

/** POST /voz (multipart: audio, store) */
app.post("/voz", async (req, res) => {
  let store: string | undefined;
  let audio: Buffer | undefined;
  let filename = "audio.m4a";
  for await (const part of req.parts()) {
    if (part.type === "file") {
      audio = await part.toBuffer();
      filename = part.filename || filename;
    } else if (part.fieldname === "store") {
      store = String(part.value);
    }
  }
  if (!audio) return res.code(400).send({ error: "Falta el audio" });
  const s = storeOf(store);
  const transcript = await transcribe(audio, filename);
  if (!transcript) return { transcripcion: "", texto: "No te escuché bien, ¿me lo repites?", audioUrl: null, accion: null };
  return reply(s, transcript);
});

/** POST /texto { store, texto } – igual que /voz pero sin audio (pruebas y respaldo de la demo). */
app.post<{ Body: { store?: string; texto: string } }>("/texto", async (req) => {
  return reply(storeOf(req.body.store), String(req.body.texto ?? ""));
});

/** Estado de la tienda para la app: total del día, clientes con deuda y reputación. */
app.get<{ Params: { store: string } }>("/tienda/:store", async (req) => storeSnapshot(new PublicKey(req.params.store)));

/** Botón de recordatorio en la app (el tendero ya está confirmando al tocarlo). */
app.post<{ Body: { store: string; wallet: string; telefono?: string } }>("/recordatorio", async (req) => {
  return ejecutarRecordatorio(new PublicKey(storeOf(req.body.store)), req.body.wallet, req.body.telefono);
});

app.get("/precios", async () => ({ productos: await getPrecios() }));

app.post("/cron/vencidos", async () => ({ sugerencias: await revisarVencidos() }));

/** WebSocket /ws?store=<PDA>: SaleEvent, RepaidEvent, FiadoEvent y SugerenciaRecordatorio. */
app.register(async (f) => {
  f.get<{ Querystring: { store?: string } }>("/ws", { websocket: true }, (socket, req) => {
    const store = storeOf(req.query.store);
    subscribe(store, socket);
    socket.send(JSON.stringify({ tipo: "hola", store }));
  });
});

app.setErrorHandler((err: any, _req, res) => {
  app.log.error(err);
  res.code(err.statusCode ?? 500).send({ error: err.message ?? "Error interno" });
});

startEventListener();
startCron();
await app.listen({ port: config.port, host: "0.0.0.0" });
