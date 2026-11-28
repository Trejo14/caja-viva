import { Firecrawl } from "firecrawl";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";

export type Producto = { nombre: string; presentacion: string; precio: number; fuente?: string };

const SCHEMA = {
  type: "object",
  properties: {
    productos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nombre: { type: "string" },
          presentacion: { type: "string" },
          precio: { type: "number" },
        },
        required: ["nombre", "presentacion", "precio"],
      },
    },
  },
  required: ["productos"],
};

const SIX_HOURS = 6 * 60 * 60 * 1000;
let cache: { at: number; productos: Producto[] } | null = null;
const firecrawl = config.firecrawlKey ? new Firecrawl({ apiKey: config.firecrawlKey }) : null;

function fallback(): Producto[] {
  const raw = readFileSync(join(process.cwd(), "data", "precios-respaldo.json"), "utf8");
  return (JSON.parse(raw).productos as Producto[]).map((p) => ({ ...p, fuente: "respaldo local" }));
}

async function scrapeAll(): Promise<Producto[]> {
  if (!firecrawl || config.priceSources.length === 0) return fallback();
  const results = await Promise.allSettled(
    config.priceSources.slice(0, 2).map(async (url) => {
      const doc: any = await firecrawl.scrape(url, {
        formats: [
          {
            type: "json",
            schema: SCHEMA,
            prompt:
              "Extrae los productos de abarrotes con su presentación (por ejemplo 600 ml o 1 kg) y su precio en pesos mexicanos.",
          },
        ],
      });
      const productos: Producto[] = doc?.json?.productos ?? [];
      return productos
        .filter((p) => p?.nombre && Number(p.precio) > 0)
        .map((p) => ({ ...p, fuente: new URL(url).hostname }));
    })
  );
  results.forEach((r) => {
    if (r.status === "rejected") console.warn("Firecrawl falló:", r.reason?.message ?? r.reason);
  });
  const productos = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  return productos.length ? productos : fallback();
}

/** Precios con caché de 6 horas y respaldo en JSON local. */
export async function getPrecios(): Promise<Producto[]> {
  if (cache && Date.now() - cache.at < SIX_HOURS) return cache.productos;
  const productos = await scrapeAll().catch((e) => {
    console.warn("Precios: usando respaldo", e?.message);
    return fallback();
  });
  cache = { at: Date.now(), productos };
  return productos;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Precio sugerido: promedio de las fuentes + margen de tiendita (10 %), redondeado a 50 centavos. */
export async function precioSugerido(producto: string) {
  const q = norm(producto).split(/\s+/).filter((w) => w.length > 2);
  const all = await getPrecios();
  const hits = all.filter((p) => q.every((w) => norm(`${p.nombre} ${p.presentacion}`).includes(w)));
  const pool = hits.length ? hits : all.filter((p) => q.some((w) => norm(p.nombre).includes(w)));
  if (!pool.length) return { encontrado: false as const, producto };
  const prom = pool.reduce((s, p) => s + Number(p.precio), 0) / pool.length;
  return {
    encontrado: true as const,
    producto,
    referencias: pool.slice(0, 4),
    promedio: Math.round(prom * 100) / 100,
    sugerido: Math.round(prom * 1.1 * 2) / 2,
  };
}
