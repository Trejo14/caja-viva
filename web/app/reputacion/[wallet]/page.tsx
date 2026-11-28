import { PublicKey } from "@solana/web3.js";
import { baseToPesos, fetchReputation, formatPesos, reputationPda } from "@caja-viva/shared";
import { CLUSTER, MXN_PER_USDC, program } from "@/lib/solana";
import { Aviso } from "@/components/Aviso";
import { IconArrow } from "@/components/Icons";

export const dynamic = "force-dynamic";

function nivel(onTime: number, late: number) {
  const total = onTime + late;
  if (total === 0) return { label: "Sin historial", pill: "pill-muted", color: "var(--soft)" };
  const pct = onTime / total;
  if (pct >= 0.9 && total >= 3) return { label: "Excelente pagador", pill: "pill-ok", color: "var(--ok-dot)" };
  if (pct >= 0.7) return { label: "Buen pagador", pill: "pill-ok", color: "var(--ok-dot)" };
  if (pct >= 0.4) return { label: "Regular", pill: "pill-warn", color: "var(--warn)" };
  return { label: "Paga tarde seguido", pill: "pill-bad", color: "var(--bad)" };
}

export default async function ReputacionPage({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  let key: PublicKey;
  try {
    key = new PublicKey(wallet);
  } catch {
    return <Aviso eyebrow="Buró del barrio" titulo="Wallet inválida." texto="Eso no parece una dirección de Solana." />;
  }
  const rep = await fetchReputation(program(), key);
  const pda = reputationPda(key).toBase58();

  if (!rep) {
    return (
      <Aviso
        eyebrow="Buró del barrio"
        titulo="Sin historial."
        texto="Esta wallet todavía no tiene fiado en ninguna tienda."
      />
    );
  }
  const n = nivel(rep.onTime, rep.late);
  const total = rep.onTime + rep.late;
  const pct = total ? Math.round((rep.onTime / total) * 100) : 0;

  const stats = [
    { label: "A tiempo", value: rep.onTime, color: "var(--ok)" },
    { label: "Tarde", value: rep.late, color: "var(--bad)" },
    { label: rep.stores === 1 ? "Tienda" : "Tiendas", value: rep.stores, color: "var(--ink)" },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-4">
        <p className="eyebrow">Buró del barrio</p>
        <p className="mono text-sm text-[color:var(--muted)]">
          {wallet.slice(0, 6)}…{wallet.slice(-6)}
        </p>
        <h1 className="display text-[64px] sm:text-[82px]">{pct}% a tiempo</h1>
        <span className={`pill ${n.pill}`}>
          <span className="dot" /> {n.label}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-[color:var(--oat)]">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: n.color }} />
      </div>

      <div className="frame grid grid-cols-3 overflow-hidden">
        {stats.map((s, i) => (
          <div key={s.label} className={`space-y-2 p-5 sm:p-6 ${i ? "border-l border-[color:var(--oat-line)]" : ""}`}>
            <p className="mono text-[11px] uppercase text-[color:var(--muted)]">{s.label}</p>
            <p className="text-4xl tracking-tight" style={{ color: s.color }}>
              {s.value}
            </p>
          </div>
        ))}
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <span className="eyebrow">Fiado pagado en total</span>
        <span className="text-3xl tracking-tight">{formatPesos(baseToPesos(rep.totalRepaid, MXN_PER_USDC))}</span>
      </div>

      <a
        className="link inline-flex items-center gap-1.5 text-sm"
        href={`https://explorer.solana.com/address/${pda}?cluster=${CLUSTER}`}
        target="_blank"
      >
        Ver la cuenta on-chain en el explorador <IconArrow className="h-4 w-4" />
      </a>
    </div>
  );
}
