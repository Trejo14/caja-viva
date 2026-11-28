/**
 * Agente de voz de Caja Viva: Claude con herramientas.
 *
 * Regla de oro: nada que mueva dinero o crédito (apuntar fiado, mandar recordatorio)
 * se ejecuta en el mismo turno. La herramienta solo deja una "acción pendiente" por tienda
 * y el agente pregunta. Si el siguiente audio del tendero es un "sí", el CÓDIGO (no el LLM)
 * ejecuta exactamente la acción pendiente.
 */
import Anthropic from "@anthropic-ai/sdk";
import { Keypair, PublicKey } from "@solana/web3.js";
import { encodeURL } from "@solana/pay";
import { ERROR_MESSAGES, baseToUsdc, formatPesos } from "@caja-viva/shared";
import { config } from "./config.js";
import { agentAddFiado, matchCustomer, storeSnapshot, toBase, type Snapshot } from "./solana.js";
import { precioSugerido } from "./prices.js";
import { speak } from "./voice.js";
import { sendReminder } from "./notify.js";

let _anthropic: Anthropic | null = null;
function getAnthropic(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY");
  return (_anthropic ??= new Anthropic({ apiKey }));
}

// ------------------------------------------------------------------ tipos de acción

export type Accion =
  | { tipo: "cobro"; url: string; montoPesos: number; montoUsdc: number; reference: string }
  | { tipo: "confirmar"; resumen: string }
  | { tipo: "fiado_apuntado"; cliente: string; montoPesos: number; signature: string }
  | { tipo: "fiado_rechazado"; cliente: string; motivo: string }
  | { tipo: "recordatorio"; cliente: string; link: string; whatsapp: string; audioUrl: string | null; via: string }
  | { tipo: "corte"; resumen: Record<string, unknown> }
  | { tipo: "cancelado" }
  | null;

type Pendiente =
  | { tipo: "fiado"; cliente: string; wallet: string; montoPesos: number; dias: number; resumen: string }
  | { tipo: "recordatorio"; cliente: string; wallet: string; resumen: string };

const pendientes = new Map<string, Pendiente & { at: number }>();
const ultimo = new Map<string, { usuario: string; agente: string }>();
const PENDIENTE_TTL = 2 * 60 * 1000;

// ------------------------------------------------------------------ herramientas

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "cobrar",
    description:
      "Genera un cobro de contado con Solana Pay: crea el QR que el cliente escanea para pagar. Úsala cuando el tendero diga 'cóbrale', 'son X pesos', 'cobra X'.",
    input_schema: {
      type: "object",
      properties: { monto_pesos: { type: "number", description: "Monto en pesos mexicanos" } },
      required: ["monto_pesos"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "apuntar_fiado",
    description:
      "Prepara apuntar un fiado (deuda) a un cliente en la libreta on-chain. NO se ejecuta hasta que el tendero confirme con un 'sí'. Úsala con 'apúntale', 'fíale', 'anótale'.",
    input_schema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "Nombre del cliente tal como lo dijo el tendero" },
        monto_pesos: { type: "number" },
        dias: { type: "integer", description: "Días para pagar. Si no lo dicen, usa 7." },
      },
      required: ["cliente", "monto_pesos", "dias"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "consultar",
    description:
      "Lee el estado real de la tienda en Solana: ventas de hoy, fiado pendiente, lista de clientes con lo que deben, límite, vencimiento y reputación. Úsala para cualquier pregunta sobre números de la tienda.",
    input_schema: {
      type: "object",
      properties: { pregunta: { type: "string" } },
      required: ["pregunta"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "corte_de_caja",
    description: "Resumen del día para el corte de caja: ventas de hoy, fiado del día, pendientes y vencidos.",
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    name: "precio_sugerido",
    description: "Sugiere a cuánto vender un producto según precios públicos de referencia.",
    input_schema: {
      type: "object",
      properties: { producto: { type: "string", description: "Producto y presentación, ej. 'coca 600 ml'" } },
      required: ["producto"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "recordar_pago",
    description:
      "Prepara mandarle a un cliente un recordatorio de pago con la voz del tendero y su link para pagar. NO se manda hasta que el tendero confirme con un 'sí'.",
    input_schema: {
      type: "object",
      properties: { cliente: { type: "string" } },
      required: ["cliente"],
      additionalProperties: false,
    },
    strict: true,
  },
];

const SYSTEM = `Eres "Caja Viva", la caja registradora por voz de una tiendita de abarrotes en México.
Hablas con el tendero o la tendera. Tus respuestas se convierten en voz, así que:
- Responde en español de México, cálido y breve: una o dos frases, sin listas, sin markdown, sin emojis.
- Di las cantidades en pesos ("cuarenta y cinco pesos" o "$45"); nunca hables de USDC ni de blockchain salvo que te pregunten.
- Usa siempre las herramientas para cobrar, apuntar fiado, consultar números o precios. Nunca inventes cifras.
- apuntar_fiado y recordar_pago solo dejan la acción pendiente: después de llamarlas, pregunta "¿Confirmo?" en una frase que repita cliente y monto.
- Si un cliente no existe en la tienda, dilo y sugiere darlo de alta desde la app.
- Si la herramienta regresa un error de límite o tope, explícalo con palabras simples.`;

async function runTool(
  store: PublicKey,
  name: string,
  input: any,
  out: { accion: Accion; snap?: Snapshot }
): Promise<string> {
  const snap = async () => (out.snap ??= await storeSnapshot(store));

  switch (name) {
    case "cobrar": {
      const montoPesos = Number(input.monto_pesos);
      if (!(montoPesos > 0)) return "Monto inválido.";
      const montoUsdc = baseToUsdc(toBase(montoPesos));
      const reference = Keypair.generate().publicKey;
      const link = new URL(`${config.webUrl}/api/pay/sale`);
      link.searchParams.set("store", store.toBase58());
      link.searchParams.set("amount", montoUsdc.toFixed(6));
      link.searchParams.set("reference", reference.toBase58());
      const url = encodeURL({ link }).toString();
      out.accion = { tipo: "cobro", url, montoPesos, montoUsdc, reference: reference.toBase58() };
      return `QR de cobro listo por ${formatPesos(montoPesos)}. Ya aparece en la pantalla.`;
    }

    case "apuntar_fiado": {
      const s = await snap();
      const c = matchCustomer(s, String(input.cliente));
      if (!c) return `No existe un cliente llamado "${input.cliente}" en esta tienda. Clientes: ${s.clientes.map((x) => x.nombre).join(", ") || "ninguno"}.`;
      const montoPesos = Math.round(Number(input.monto_pesos) * 100) / 100;
      if (!(montoPesos > 0)) return "Monto inválido.";
      const dias = Number.isFinite(Number(input.dias)) ? Number(input.dias) : 7;
      if (c.debe + montoPesos > c.limite + 0.01) {
        return `No se puede: ${c.nombre} ya debe ${formatPesos(c.debe)} y su límite es ${formatPesos(c.limite)}. Le quedan ${formatPesos(Math.max(0, c.limite - c.debe))}.`;
      }
      const resumen = `apuntarle ${formatPesos(montoPesos)} a ${c.nombre}, a pagar en ${dias} días`;
      pendientes.set(store.toBase58(), { tipo: "fiado", cliente: c.nombre, wallet: c.wallet, montoPesos, dias, resumen, at: Date.now() });
      out.accion = { tipo: "confirmar", resumen };
      return `PENDIENTE de confirmación: ${resumen}. Quedaría debiendo ${formatPesos(c.debe + montoPesos)}. Pregunta al tendero si confirma.`;
    }

    case "recordar_pago": {
      const s = await snap();
      const c = matchCustomer(s, String(input.cliente));
      if (!c) return `No existe un cliente llamado "${input.cliente}".`;
      if (c.debe <= 0) return `${c.nombre} no debe nada.`;
      const resumen = `mandarle a ${c.nombre} un recordatorio por ${formatPesos(c.debe)}`;
      pendientes.set(store.toBase58(), { tipo: "recordatorio", cliente: c.nombre, wallet: c.wallet, resumen, at: Date.now() });
      out.accion = { tipo: "confirmar", resumen };
      return `PENDIENTE de confirmación: ${resumen}. Pregunta al tendero si confirma.`;
    }

    case "consultar":
      return JSON.stringify(await snap());

    case "corte_de_caja": {
      const s = await snap();
      const resumen = {
        ventasHoy: s.ventasHoy,
        fiadoApuntadoHoyPorAgente: s.fiadoAgenteHoy,
        fiadoPendienteTotal: s.fiadoPendiente,
        clientesConDeuda: s.clientes.filter((c) => c.debe > 0).length,
        vencidos: s.clientes.filter((c) => c.vencido).map((c) => ({ nombre: c.nombre, debe: c.debe })),
        quienDebeMas: s.clientes[0]?.debe ? { nombre: s.clientes[0].nombre, debe: s.clientes[0].debe } : null,
      };
      out.accion = { tipo: "corte", resumen };
      return JSON.stringify(resumen);
    }

    case "precio_sugerido":
      return JSON.stringify(await precioSugerido(String(input.producto)));

    default:
      return `Herramienta desconocida: ${name}`;
  }
}

// ------------------------------------------------------------------ ejecución confirmada

export async function ejecutarRecordatorio(store: PublicKey, wallet: string, telefono?: string) {
  const s = await storeSnapshot(store);
  const c = s.clientes.find((x) => x.wallet === wallet);
  if (!c) throw new Error("Cliente no encontrado");
  const texto = `Hola ${c.nombre}, le hablo de la tienda. Nada más para recordarle que tiene pendientes ${formatPesos(c.debe)} de su cuenta. Le mando su link para pagar desde el celular. ¡Muchas gracias!`;
  const nota = await speak(texto, "tendero").catch((e) => {
    console.warn("TTS recordatorio falló:", e?.message);
    return null;
  });
  const link = `${config.webUrl}/pagar/${store.toBase58()}/${wallet}${nota ? `?nota=${nota.id}` : ""}`;
  const envio = await sendReminder(telefono, `Recordatorio de tu tienda: debes ${formatPesos(c.debe)}.`, link);
  return { cliente: c.nombre, link, whatsapp: envio.whatsapp, audioUrl: nota?.url ?? null, via: envio.via };
}

async function ejecutarPendiente(store: PublicKey, p: Pendiente): Promise<{ texto: string; accion: Accion }> {
  if (p.tipo === "fiado") {
    const r = await agentAddFiado(store, new PublicKey(p.wallet), p.montoPesos, p.dias);
    if (r.ok) {
      return {
        texto: `Listo, le apunté ${formatPesos(p.montoPesos)} a ${p.cliente}.`,
        accion: { tipo: "fiado_apuntado", cliente: p.cliente, montoPesos: p.montoPesos, signature: r.signature },
      };
    }
    const motivo = (r.code && ERROR_MESSAGES[r.code]) || r.motivo;
    return { texto: `No pude apuntarlo: ${motivo}`, accion: { tipo: "fiado_rechazado", cliente: p.cliente, motivo } };
  }
  const r = await ejecutarRecordatorio(store, p.wallet);
  return {
    texto: r.via === "sms" ? `Listo, le mandé el recordatorio a ${p.cliente}.` : `Listo, aquí está el link para mandárselo a ${p.cliente} por WhatsApp.`,
    accion: { tipo: "recordatorio", ...r },
  };
}

const SI = /^\s*(s[ií]+|sale|va+|dale|ok(ey)?|okay|confirm[oa]|correcto|as[ií] es|[aá]ndale|claro|hazlo|por favor)\b/i;
const NO = /^\s*(no+|cancela|olv[ií]dalo|mejor no|espera)\b/i;

// ------------------------------------------------------------------ entrada principal

export async function handleUtterance(storeAddr: string, texto: string): Promise<{ texto: string; accion: Accion }> {
  const store = new PublicKey(storeAddr);
  const key = store.toBase58();

  // 1) ¿Hay algo esperando un "sí"?
  const p = pendientes.get(key);
  if (p) {
    pendientes.delete(key);
    if (Date.now() - p.at < PENDIENTE_TTL) {
      if (SI.test(texto)) return ejecutarPendiente(store, p);
      if (NO.test(texto)) return { texto: "Va, lo cancelé.", accion: { tipo: "cancelado" } };
    }
    // Cualquier otra cosa: se descarta la pendiente y se atiende lo nuevo.
  }

  // 2) Claude con herramientas (un turno por audio; el estado vive en la cadena).
  const out: { accion: Accion; snap?: Snapshot } = { accion: null };
  const prev = ultimo.get(key);
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: prev
        ? `(Contexto: antes el tendero dijo "${prev.usuario}" y respondiste "${prev.agente}".)\n\nEl tendero dice: ${texto}`
        : `El tendero dice: ${texto}`,
    },
  ];

  let respuesta = "";
  for (let i = 0; i < 5; i++) {
    const res = await getAnthropic().beta.messages.create({
      model: config.claudeModel,
      max_tokens: 4096,
      system: SYSTEM,
      tools,
      messages,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as any);

    if (res.stop_reason === "refusal") {
      respuesta = "Perdón, con eso no te puedo ayudar.";
      break;
    }
    messages.push({ role: "assistant", content: res.content });
    const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    respuesta = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .trim();
    if (res.stop_reason !== "tool_use" || toolUses.length === 0) break;

    const results = await Promise.all(
      toolUses.map(async (t): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        try {
          return { type: "tool_result", tool_use_id: t.id, content: await runTool(store, t.name, t.input, out) };
        } catch (e) {
          return { type: "tool_result", tool_use_id: t.id, content: `Error: ${(e as Error).message}`, is_error: true };
        }
      })
    );
    messages.push({ role: "user", content: results });
  }

  if (!respuesta) respuesta = out.accion?.tipo === "cobro" ? `Listo, cóbrale ${formatPesos(out.accion.montoPesos)}.` : "Listo.";
  ultimo.set(key, { usuario: texto, agente: respuesta });
  return { texto: respuesta, accion: out.accion };
}

export function pendingFor(store: string) {
  return pendientes.get(store) ?? null;
}
