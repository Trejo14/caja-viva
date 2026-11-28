import Link from "next/link";

export default function Home() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="h-14 w-14" />
        <h1 className="text-4xl font-black">Caja Viva</h1>
      </div>
      <p className="text-xl text-[color:var(--muted)]">
        La caja registradora por voz para la tiendita. “Cóbrale 45 pesos” y aparece un QR de Solana Pay.
        “Apúntale 80 a doña Rosa” y queda en la libreta del fiado on-chain.
      </p>
      <div className="card space-y-3 text-lg">
        <p>🧾 Cobros con Solana Pay en USDC</p>
        <p>📒 Fiado con límite por cliente</p>
        <p>⭐ Reputación compartida entre tiendas: el buró de crédito del barrio</p>
        <p>🔊 Recordatorios con la voz del tendero</p>
      </div>
      <p className="text-[color:var(--muted)]">
        ¿Te llegó un link de cobro? Ábrelo para pagar tu fiado. Consulta una reputación en{" "}
        <code>/reputacion/&lt;wallet&gt;</code>.
      </p>
      <Link className="btn btn-ghost" href="https://github.com/Trejo14/caja-viva" target="_blank">
        Código en GitHub
      </Link>
    </div>
  );
}
