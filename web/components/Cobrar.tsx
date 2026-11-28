"use client";
import { useEffect, useState } from "react";
import { Keypair, type PublicKey } from "@solana/web3.js";
import { encodeURL } from "@solana/pay";
import QRCode from "qrcode";
import { IconCheck } from "@/components/Icons";

const MXN_PER_USDC = Number(process.env.NEXT_PUBLIC_MXN_PER_USDC || 18);
const RAPIDOS = [20, 45, 100, 200];

type Cobro = { pesos: number; reference: PublicKey; url: string; qr: string };

/** El tendero escribe un monto en pesos y sale un QR de Solana Pay que el cliente escanea. */
export function Cobrar({ store }: { store: string }) {
  const [monto, setMonto] = useState("");
  const [cobro, setCobro] = useState<Cobro | null>(null);
  const [pagado, setPagado] = useState(false);

  async function generar(pesos: number) {
    if (!(pesos > 0)) return;
    const reference = Keypair.generate().publicKey;
    const q = new URLSearchParams({
      store,
      amount: (pesos / MXN_PER_USDC).toFixed(6),
      reference: reference.toBase58(),
    });
    const url = encodeURL({ link: new URL(`/api/pay/sale?${q}`, window.location.origin) }).toString();
    const qr = await QRCode.toDataURL(url, { width: 360, margin: 1, color: { dark: "#000000", light: "#ffffff" } });
    setPagado(false);
    setCobro({ pesos, reference, url, qr });
  }

  function reiniciar() {
    setCobro(null);
    setMonto("");
  }

  useEffect(() => {
    if (!cobro || pagado) return;
    const id = setInterval(async () => {
      const r = await fetch(`/api/pay/status?reference=${cobro.reference.toBase58()}`).then((r) => r.json());
      if (r.paid) setPagado(true);
    }, 2500);
    return () => clearInterval(id);
  }, [cobro, pagado]);

  const usdc = (p: number) => (p / MXN_PER_USDC).toFixed(2);

  return (
    <section className="panel space-y-6">
      <div className="flex items-center justify-between">
        <p className="eyebrow">Cobrar</p>
        {cobro && !pagado && (
          <span className="pill pill-dark">
            <span className="dot dot-live" /> Esperando pago
          </span>
        )}
      </div>

      {!cobro && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generar(Number(monto));
          }}
          className="space-y-5"
        >
          <label className="flex items-baseline gap-2 border-b border-white/15 pb-3">
            <span className="display text-5xl text-white/40">$</span>
            <input
              inputMode="decimal"
              value={monto}
              onChange={(e) => setMonto(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder="0"
              className="display w-full bg-transparent text-6xl outline-none placeholder:text-white/25"
            />
            <span className="mono text-xs uppercase text-white/50">MXN</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {RAPIDOS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setMonto(String(p))}
                className="rounded-full bg-white/10 px-4 py-2 text-sm font-medium transition hover:bg-white/20"
              >
                ${p}
              </button>
            ))}
          </div>
          <p className="mono h-4 text-[11px] uppercase text-white/50">
            {Number(monto) > 0 ? `≈ ${usdc(Number(monto))} USDC` : ""}
          </p>
          <button className="btn btn-light" disabled={!(Number(monto) > 0)}>
            Generar QR de cobro
          </button>
        </form>
      )}

      {cobro && pagado && (
        <div className="space-y-4 py-6 text-center">
          <IconCheck className="mx-auto h-14 w-14 text-[#7ed37c]" />
          <p className="display text-5xl">${cobro.pesos} recibidos</p>
          <p className="mono text-[11px] uppercase text-white/60">{usdc(cobro.pesos)} USDC · confirmado en Solana</p>
          <button className="btn btn-light mx-auto !w-auto" onClick={reiniciar}>
            Nuevo cobro
          </button>
        </div>
      )}

      {cobro && !pagado && (
        <div className="space-y-5 text-center">
          <div>
            <p className="display text-6xl">${cobro.pesos}</p>
            <p className="mono mt-2 text-[11px] uppercase text-white/50">≈ {usdc(cobro.pesos)} USDC</p>
          </div>
          <img src={cobro.qr} alt="QR de Solana Pay" className="mx-auto w-60 rounded-2xl bg-white p-3" />
          <p className="text-sm text-white/60">Escanea con Phantom o Solflare.</p>
          <div className="flex justify-center gap-5 text-sm">
            <a href={cobro.url} className="text-white/70 underline-offset-4 hover:underline">
              Abrir en este dispositivo
            </a>
            <button onClick={reiniciar} className="text-white/70 underline-offset-4 hover:underline">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
