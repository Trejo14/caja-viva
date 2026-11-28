"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Estado, estadoDe } from "@/components/Estado";
import { IconArrow, IconStore } from "@/components/Icons";

const formatPesos = (p: number) =>
  `$${p.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

type Cuenta = { store: string; name: string; owedPesos: number; limitPesos: number; dueTs: number };

const corto = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

/** El cliente conecta su wallet y ve lo que debe en cada tienda, con link para pagar. */
export function MisCuentas() {
  const { publicKey } = useWallet();
  const [cuentas, setCuentas] = useState<Cuenta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey) {
      setCuentas(null);
      return;
    }
    setError(null);
    fetch(`/api/cuentas?wallet=${publicKey.toBase58()}`)
      .then((r) => r.json())
      .then((r) => (r.error ? setError(r.error) : setCuentas(r.cuentas)))
      .catch((e) => setError(String(e)));
  }, [publicKey]);

  const wallet = publicKey?.toBase58();
  const total = cuentas?.reduce((s, c) => s + c.owedPesos, 0) ?? 0;

  return (
    <div className="card grid gap-8 md:grid-cols-[1fr_1.4fr]">
      <div className="space-y-4">
        <p className="eyebrow">Mi fiado</p>
        <h2 className="display text-4xl sm:text-[56px]">
          {cuentas && cuentas.length > 0 ? formatPesos(total) : "¿Cuánto debo?"}
        </h2>
        <p className="leading-[1.3] text-[color:var(--muted)]">
          {cuentas && cuentas.length > 0
            ? `Pendiente en ${cuentas.length} ${cuentas.length === 1 ? "tienda" : "tiendas"}.`
            : "Conecta tu wallet para ver tus cuentas en todas las tiendas y pagarlas."}
        </p>
        <WalletMultiButton />
        {wallet && (
          <p>
            <Link href={`/reputacion/${wallet}`} className="link inline-flex items-center gap-1.5">
              Ver mi reputación <IconArrow className="h-4 w-4" />
            </Link>
          </p>
        )}
      </div>

      <div className="rounded-2xl bg-white px-5 py-2">
        {error && <p className="py-6 text-[color:var(--bad)]">{error}</p>}

        {!wallet && (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 py-8 text-center text-[color:var(--soft)]">
            <IconStore className="h-7 w-7" />
            <p className="mono text-[11px] uppercase">Tus cuentas aparecerán aquí</p>
          </div>
        )}

        {wallet && !cuentas && !error && (
          <div className="space-y-3 py-4">
            {[0, 1].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-[color:var(--oat)]" />
            ))}
          </div>
        )}

        {cuentas && cuentas.length === 0 && (
          <div className="flex min-h-40 flex-col items-center justify-center gap-1 py-8 text-center">
            <p className="text-lg font-medium">No debes nada.</p>
            <p className="text-sm text-[color:var(--muted)]">Esta wallet no tiene fiado en ninguna tienda.</p>
          </div>
        )}

        {cuentas && cuentas.length > 0 && (
          <ul>
            {cuentas.map((c) => (
              <li key={c.store}>
                <Link href={`/pagar/${c.store}/${wallet}`} className="row">
                  <span className="flex items-center gap-3">
                    <span className="avatar">
                      <IconStore className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block font-medium">Tienda {corto(c.store)}</span>
                      <span className="flex items-center gap-2 text-sm text-[color:var(--muted)]">
                        <Estado estado={estadoDe(c.owedPesos > 0, c.dueTs)} /> límite {formatPesos(c.limitPesos)}
                      </span>
                    </span>
                  </span>
                  <span className="text-xl font-medium tracking-tight">{formatPesos(c.owedPesos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
