import Link from "next/link";
import { MisCuentas } from "@/components/MisCuentas";
import { Buscar } from "@/components/Buscar";
import { IconBook, IconCheck, IconMic, IconQr, IconSpeaker, IconStar } from "@/components/Icons";

const DEMO_STORE = process.env.NEXT_PUBLIC_DEMO_STORE || "";

const CAPACIDADES = [
  { Icon: IconMic, title: "Cobra con la voz", text: "“Cóbrale 45 pesos” y aparece el QR." },
  { Icon: IconBook, title: "Fiado on-chain", text: "Límite por cliente y fecha de pago." },
  { Icon: IconStar, title: "Buró del barrio", text: "Reputación compartida entre tiendas." },
  { Icon: IconSpeaker, title: "Recordatorios", text: "Con la voz del propio tendero." },
];

/** QR decorativo de 13×13: tres patrones de esquina y relleno pseudoaleatorio fijo. */
const QR_MOCK = Array.from({ length: 169 }, (_, i) => {
  const x = i % 13;
  const y = Math.floor(i / 13);
  for (const [fx, fy] of [[0, 0], [8, 0], [0, 8]]) {
    const dx = x - fx;
    const dy = y - fy;
    if (dx >= 0 && dx < 5 && dy >= 0 && dy < 5) {
      return dx === 0 || dx === 4 || dy === 0 || dy === 4 || (dx === 2 && dy === 2);
    }
    if (dx >= -1 && dx <= 5 && dy >= -1 && dy <= 5) return false;
  }
  return (x * 7 + y * 13 + x * y) % 5 < 2;
});

export default function Home() {
  return (
    <div className="space-y-16 sm:space-y-24">
      {/* hero */}
      <section className="space-y-10">
        <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr] lg:items-end">
          <div className="space-y-5">
            <p className="eyebrow">Caja registradora · Solana Pay</p>
            <h1 className="display text-[52px] sm:text-[72px] lg:text-[82px]">
              La caja de la tiendita, <span className="text-[color:var(--soft)]">ahora habla.</span>
            </h1>
          </div>
          <div className="space-y-5">
            <p className="text-base leading-[1.3] text-[color:var(--muted)]">
              Cobra con QR en USDC, apunta el fiado on-chain y deja que el cliente pague desde su celular. Todo con
              la voz del tendero.
            </p>
            <div className="flex flex-wrap gap-2">
              {DEMO_STORE && (
                <Link href={`/tienda/${DEMO_STORE}`} className="btn !w-auto">
                  Abrir la tienda de demo
                </Link>
              )}
              <a href="#mi-fiado" className={`btn !w-auto ${DEMO_STORE ? "btn-ghost" : ""}`}>
                Pagar mi fiado
              </a>
            </div>
          </div>
        </div>

        {/* demo del producto */}
        <div className="panel relative overflow-hidden !p-0">
          <div
            className="absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-90"
            style={{ background: "var(--terracotta)" }}
            aria-hidden
          />
          <div className="relative grid gap-6 p-6 sm:p-10 md:grid-cols-3 md:items-center">
            <div className="space-y-3">
              <p className="mono text-[11px] uppercase tracking-wide text-white/60">Tendero · voz</p>
              <p className="text-2xl leading-tight sm:text-3xl">“Cóbrale 45 pesos.”</p>
              <div className="flex items-end gap-1" aria-hidden>
                {[6, 14, 9, 18, 12, 20, 8, 15, 10, 5, 13, 7].map((h, i) => (
                  <span key={i} className="w-1.5 rounded-full bg-white/40" style={{ height: h * 1.4 }} />
                ))}
              </div>
            </div>
            <div className="mx-auto w-full max-w-[220px] space-y-3 rounded-2xl bg-white p-5 text-center text-black">
              <p className="mono text-[11px] uppercase text-[color:var(--muted)]">A cobrar</p>
              <p className="display text-5xl">$45</p>
              <div className="mx-auto grid w-28 grid-cols-[repeat(13,1fr)]" aria-hidden>
                {QR_MOCK.map((on, i) => (
                  <span key={i} className={`aspect-square ${on ? "bg-black" : ""}`} />
                ))}
              </div>
              <p className="flex items-center justify-center gap-1.5 text-xs text-[color:var(--muted)]">
                <IconQr className="h-3.5 w-3.5" /> Solana Pay
              </p>
            </div>
            <div className="space-y-2 md:justify-self-end">
              <div className="flex items-center gap-3 rounded-2xl bg-black/50 px-4 py-3 backdrop-blur">
                <IconCheck className="h-6 w-6 text-[#7ed37c]" />
                <div>
                  <p className="text-sm font-medium">Pago recibido</p>
                  <p className="mono text-[11px] uppercase text-white/60">$45 MXN · 2.50 USDC</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-black/30 px-4 py-3 backdrop-blur">
                <IconBook className="h-6 w-6 text-white/70" />
                <div>
                  <p className="text-sm font-medium">Doña Rosa · fiado</p>
                  <p className="mono text-[11px] uppercase text-white/60">$80 · vence el viernes</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* capacidades */}
        <div className="frame grid grid-cols-2 overflow-hidden md:grid-cols-4">
          {CAPACIDADES.map(({ Icon, title, text }, i) => (
            <div
              key={title}
              className={`space-y-3 p-5 sm:p-6 ${i % 2 ? "border-l" : ""} ${i >= 2 ? "border-t md:border-t-0" : ""} ${
                i === 2 ? "md:border-l" : ""
              } border-[color:var(--oat-line)]`}
            >
              <Icon className="h-6 w-6" />
              <div>
                <p className="font-medium">{title}</p>
                <p className="text-sm leading-[1.3] text-[color:var(--muted)]">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="mi-fiado" className="scroll-mt-20">
        <MisCuentas />
      </section>

      <section className="space-y-6">
        <div className="space-y-2">
          <p className="eyebrow">Herramientas</p>
          <h2 className="display text-4xl sm:text-[56px]">Para clientes y tenderos.</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Buscar
            base="/reputacion"
            eyebrow="Buró del barrio"
            titulo="¿Esta wallet paga a tiempo?"
            placeholder="Wallet del cliente"
            boton="Ver reputación"
          />
          <Buscar
            base="/tienda"
            eyebrow="Soy tendero"
            titulo="Cobra con QR y revisa la libreta."
            placeholder="Dirección de la tienda"
            boton="Abrir tienda"
          />
        </div>
      </section>
    </div>
  );
}
