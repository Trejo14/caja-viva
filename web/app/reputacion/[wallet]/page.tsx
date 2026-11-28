import { PublicKey } from "@solana/web3.js";
import { baseToPesos, fetchReputation, formatPesos, reputationPda } from "@caja-viva/shared";
import { CLUSTER, MXN_PER_USDC, program } from "@/lib/solana";

export const dynamic = "force-dynamic";

function nivel(onTime: number, late: number) {
  const total = onTime + late;
  if (total === 0) return { label: "Sin historial", color: "var(--muted)" };
  const pct = onTime / total;
  if (pct >= 0.9 && total >= 3) return { label: "Excelente pagador", color: "var(--ok)" };
  if (pct >= 0.7) return { label: "Buen pagador", color: "var(--ok)" };
  if (pct >= 0.4) return { label: "Regular", color: "var(--brand)" };
  return { label: "Paga tarde seguido", color: "var(--bad)" };
}

export default async function ReputacionPage({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  let key: PublicKey;
  try {
    key = new PublicKey(wallet);
  } catch {
    return <p className="text-2xl">Wallet inválida.</p>;
  }
  const rep = await fetchReputation(program(), key);
  const pda = reputationPda(key).toBase58();

  if (!rep) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-black">Reputación</h1>
        <p className="card text-xl">Esta wallet todavía no tiene historial de fiado en ninguna tienda.</p>
      </div>
    );
  }
  const n = nivel(rep.onTime, rep.late);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-lg text-[color:var(--muted)]">Buró del barrio</p>
        <h1 className="text-3xl font-black break-all">
          {wallet.slice(0, 4)}…{wallet.slice(-4)}
        </h1>
        <p className="mt-2 text-2xl font-bold" style={{ color: n.color }}>
          {n.label}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="card">
          <p className="text-5xl font-black text-[color:var(--ok)]">{rep.onTime}</p>
          <p className="text-[color:var(--muted)]">a tiempo</p>
        </div>
        <div className="card">
          <p className="text-5xl font-black text-[color:var(--bad)]">{rep.late}</p>
          <p className="text-[color:var(--muted)]">tarde</p>
        </div>
        <div className="card">
          <p className="text-5xl font-black">{rep.stores}</p>
          <p className="text-[color:var(--muted)]">{rep.stores === 1 ? "tienda" : "tiendas"}</p>
        </div>
      </div>
      <p className="card text-xl">
        Ha pagado en total <b>{formatPesos(baseToPesos(rep.totalRepaid, MXN_PER_USDC))}</b> de fiado.
      </p>
      <a
        className="block text-center text-[color:var(--muted)] underline"
        href={`https://explorer.solana.com/address/${pda}?cluster=${CLUSTER}`}
        target="_blank"
      >
        Ver la cuenta on-chain en el explorador
      </a>
    </div>
  );
}
