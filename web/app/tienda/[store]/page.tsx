import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { BN, baseToPesos, fetchCustomers, fetchStore, formatPesos } from "@caja-viva/shared";
import { CLUSTER, MXN_PER_USDC, program } from "@/lib/solana";
import { Cobrar } from "@/components/Cobrar";
import { Estado, estadoDe } from "@/components/Estado";
import { Aviso } from "@/components/Aviso";
import { IconArrow } from "@/components/Icons";

export const dynamic = "force-dynamic";

const pesos = (v: BN) => formatPesos(baseToPesos(v, MXN_PER_USDC));

export default async function TiendaPage({ params }: { params: Promise<{ store: string }> }) {
  const { store } = await params;
  let key: PublicKey;
  try {
    key = new PublicKey(store);
  } catch {
    return <Aviso eyebrow="Tienda" titulo="Dirección inválida." texto="Eso no parece una dirección de Solana." />;
  }

  const prog = program();
  const s = await fetchStore(prog, key);
  if (!s) {
    return (
      <Aviso
        eyebrow="Tienda"
        titulo="Tienda no encontrada."
        texto={`No hay una tienda de Caja Viva en esa dirección (${CLUSTER}).`}
      />
    );
  }
  const clientes = (await fetchCustomers(prog, key)).sort((a, b) => Number(b.owed.sub(a.owed).toString()));
  // sales_today solo vale si day_start es de hoy (el programa lo reinicia en la siguiente venta).
  const hoy = Date.now() / 1000 - s.dayStart.toNumber() < 86400;

  const stats = [
    { label: "Ventas hoy", value: hoy ? pesos(s.salesToday) : "$0" },
    { label: "Ventas totales", value: pesos(s.totalSales) },
    { label: "Fiado por cobrar", value: pesos(s.fiadoOutstanding) },
  ];

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <p className="eyebrow">Mi tienda</p>
          <h1 className="display text-5xl sm:text-[72px]">
            {store.slice(0, 4)}…{store.slice(-4)}
          </h1>
        </div>
        <a
          className="link inline-flex items-center gap-1.5 text-sm"
          href={`https://explorer.solana.com/address/${store}?cluster=${CLUSTER}`}
          target="_blank"
        >
          Ver en el explorador <IconArrow className="h-4 w-4" />
        </a>
      </div>

      <div className="frame grid grid-cols-3 overflow-hidden">
        {stats.map((st, i) => (
          <div key={st.label} className={`space-y-2 p-4 sm:p-6 ${i ? "border-l border-[color:var(--oat-line)]" : ""}`}>
            <p className="mono text-[11px] uppercase text-[color:var(--muted)]">{st.label}</p>
            <p className="text-2xl tracking-tight sm:text-4xl">{st.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <Cobrar store={store} />

        <section className="card space-y-5">
          <div className="space-y-2">
            <p className="eyebrow">Libreta del fiado</p>
            <p className="text-sm text-[color:var(--muted)]">
              {clientes.length} {clientes.length === 1 ? "cliente" : "clientes"} · toca uno para abrir su link de pago
            </p>
          </div>
          <div className="rounded-2xl bg-white px-4 py-1">
            {clientes.length === 0 && (
              <p className="py-8 text-center text-[color:var(--muted)]">Todavía no hay clientes con fiado.</p>
            )}
            <ul>
              {clientes.map((c) => (
                <li key={c.address.toBase58()}>
                  <Link href={`/pagar/${store}/${c.wallet.toBase58()}`} className="row">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="avatar">{c.name.trim().charAt(0).toUpperCase() || "?"}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{c.name}</span>
                        <span className="flex items-center gap-2 text-xs text-[color:var(--muted)]">
                          <Estado estado={estadoDe(c.owed.gtn(0), c.dueTs.toNumber())} />
                          límite {pesos(c.limit)}
                        </span>
                      </span>
                    </span>
                    <span className="text-xl font-medium tracking-tight">{pesos(c.owed)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
