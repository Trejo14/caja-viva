import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { baseToPesos, customerPda, fetchReputation, formatPesos } from "@caja-viva/shared";
import { BACKEND_URL, MXN_PER_USDC, program } from "@/lib/solana";
import { PayFiado } from "@/components/PayFiado";
import { Estado, estadoDe } from "@/components/Estado";
import { Aviso } from "@/components/Aviso";
import { IconArrow, IconCalendar, IconSpeaker, IconStar } from "@/components/Icons";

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
    return <Aviso eyebrow="Pago de fiado" titulo="Este link no es válido." />;
  }

  const prog = program();
  const [c, rep] = await Promise.all([
    prog.account.customer.fetchNullable(customerPda(storeKey, customerKey)),
    fetchReputation(prog, customerKey),
  ]);
  if (!c) return <Aviso eyebrow="Pago de fiado" titulo="No encontramos esta cuenta." />;

  const owedPesos = baseToPesos(c.owed, MXN_PER_USDC);
  const limitPesos = baseToPesos(c.limit, MXN_PER_USDC);
  const due = c.dueTs.toNumber();
  const estado = estadoDe(c.owed.gtn(0), due);
  const uso = limitPesos > 0 ? Math.min(100, (owedPesos / limitPesos) * 100) : 0;
  const audioSrc = nota && /^[\w-]+$/.test(nota) ? `${BACKEND_URL}/audio/${nota}.mp3` : null;

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <div className="space-y-3">
        <p className="eyebrow">Hola, {c.name}</p>
        <h1 className="display text-[64px] sm:text-[82px]">{formatPesos(owedPesos)}</h1>
        <div className="flex flex-wrap items-center gap-3 text-[color:var(--muted)]">
          <Estado estado={estado} />
          <span className="mono text-[11px] uppercase">
            ≈ {(Number(c.owed.toString()) / 1e6).toFixed(2)} USDC · límite {formatPesos(limitPesos)}
          </span>
        </div>
      </div>

      <div className="card space-y-5">
        <div className="space-y-2">
          <div className="flex justify-between">
            <p className="mono text-[11px] uppercase text-[color:var(--muted)]">Uso del límite</p>
            <p className="mono text-[11px] uppercase text-[color:var(--muted)]">{Math.round(uso)}%</p>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white">
            <div
              className="h-full rounded-full"
              style={{ width: `${uso}%`, background: estado === "vencido" ? "var(--bad)" : "var(--copper)" }}
            />
          </div>
        </div>
        {c.owed.gtn(0) && due > 0 && (
          <p className="flex items-center gap-2" style={{ color: estado === "vencido" ? "var(--bad)" : "var(--ink)" }}>
            <IconCalendar className="h-5 w-5" />
            {estado === "vencido" ? `Venció el ${fecha(due)}` : `Vence el ${fecha(due)}`}
          </p>
        )}
        {audioSrc && (
          <div className="space-y-2 rounded-2xl bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <IconSpeaker className="h-4 w-4" /> Mensaje de tu tienda
            </p>
            <audio controls autoPlay src={audioSrc} className="w-full" />
          </div>
        )}
      </div>

      {c.owed.gtn(0) ? (
        <PayFiado store={store} customer={customer} owedUsdc={Number(c.owed.toString()) / 1e6} owedPesos={owedPesos} />
      ) : (
        <div className="card space-y-2 text-center">
          <p className="display text-4xl text-[color:var(--ok)]">Estás al corriente.</p>
          <p className="text-[color:var(--muted)]">No tienes fiado pendiente en esta tienda.</p>
        </div>
      )}

      {rep && (
        <Link href={`/reputacion/${customer}`} className="frame flex items-center justify-between gap-4 p-5 hover:bg-[color:var(--oat)]">
          <span className="flex items-center gap-3">
            <span className="icon-tile">
              <IconStar className="h-4 w-4" />
            </span>
            <span>
              <span className="block font-medium">Tu reputación</span>
              <span className="text-sm text-[color:var(--muted)]">
                {rep.onTime} a tiempo · {rep.late} tarde · {rep.stores} {rep.stores === 1 ? "tienda" : "tiendas"}
              </span>
            </span>
          </span>
          <IconArrow className="h-5 w-5 text-[color:var(--copper)]" />
        </Link>
      )}
    </div>
  );
}
