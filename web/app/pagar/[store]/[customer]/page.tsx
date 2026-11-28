import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { baseToPesos, customerPda, fetchReputation, formatPesos } from "@caja-viva/shared";
import { BACKEND_URL, MXN_PER_USDC, program } from "@/lib/solana";
import { PayFiado } from "@/components/PayFiado";

export const dynamic = "force-dynamic";

function fecha(ts: number) {
  return new Date(ts * 1000).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
}

export default async function PagarPage({
  params,
  searchParams,
}: {
  params: Promise<{ store: string; customer: string }>;
  searchParams: Promise<{ nota?: string }>;
}) {
  const { store, customer } = await params;
  const { nota } = await searchParams;
  let storeKey: PublicKey, customerKey: PublicKey;
  try {
    storeKey = new PublicKey(store);
    customerKey = new PublicKey(customer);
  } catch {
    return <p className="text-2xl">Link inválido.</p>;
  }

  const prog = program();
  const [c, rep] = await Promise.all([
    prog.account.customer.fetchNullable(customerPda(storeKey, customerKey)),
    fetchReputation(prog, customerKey),
  ]);
  if (!c) return <p className="text-2xl">No encontramos esta cuenta de fiado.</p>;

  const owedPesos = baseToPesos(c.owed, MXN_PER_USDC);
  const due = c.dueTs.toNumber();
  const vencido = c.owed.gtn(0) && due > 0 && due < Date.now() / 1000;
  const audioSrc = nota && /^[\w-]+$/.test(nota) ? `${BACKEND_URL}/audio/${nota}.mp3` : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-lg text-[color:var(--muted)]">Hola,</p>
        <h1 className="text-4xl font-black">{c.name}</h1>
      </div>

      {audioSrc && (
        <div className="card space-y-2">
          <p className="text-lg font-bold">🔊 Mensaje de tu tienda</p>
          <audio controls autoPlay src={audioSrc} className="w-full" />
        </div>
      )}

      <div className="card space-y-2">
        <p className="text-lg text-[color:var(--muted)]">Tu cuenta pendiente</p>
        <p className="text-6xl font-black text-[color:var(--brand)]">{formatPesos(owedPesos)}</p>
        <p className="text-sm text-[color:var(--muted)]">
          ≈ {(Number(c.owed.toString()) / 1e6).toFixed(2)} USDC · límite {formatPesos(baseToPesos(c.limit, MXN_PER_USDC))}
        </p>
        {c.owed.gtn(0) && due > 0 && (
          <p className={`text-xl font-bold ${vencido ? "text-[color:var(--bad)]" : "text-[color:var(--ok)]"}`}>
            {vencido ? `Venció el ${fecha(due)}` : `Vence el ${fecha(due)}`}
          </p>
        )}
      </div>

      {c.owed.gtn(0) ? (
        <PayFiado store={store} customer={customer} owedUsdc={Number(c.owed.toString()) / 1e6} owedPesos={owedPesos} />
      ) : (
        <p className="card text-2xl font-bold text-[color:var(--ok)]">¡Estás al corriente! 🎉</p>
      )}

      {rep && (
        <Link href={`/reputacion/${customer}`} className="block card text-lg">
          ⭐ Tu reputación: {rep.onTime} pagos a tiempo, {rep.late} tarde, en {rep.stores}{" "}
          {rep.stores === 1 ? "tienda" : "tiendas"} →
        </Link>
      )}
    </div>
  );
}
