"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { IconArrow } from "@/components/Icons";

/** Formulario que valida una llave pública y navega a `${base}/<llave>`. */
export function Buscar({
  base,
  eyebrow,
  titulo,
  placeholder,
  boton,
}: {
  base: string;
  eyebrow: string;
  titulo: string;
  placeholder: string;
  boton: string;
}) {
  const router = useRouter();
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const v = valor.trim();
    try {
      new PublicKey(v);
    } catch {
      setError("Esa no es una dirección de Solana válida.");
      return;
    }
    router.push(`${base}/${v}`);
  }

  return (
    <form onSubmit={enviar} className="card flex flex-col gap-6">
      <div className="space-y-3">
        <p className="eyebrow">{eyebrow}</p>
        <h3 className="text-[22px] font-medium leading-tight">{titulo}</h3>
      </div>
      <div className="mt-auto space-y-3">
        <input
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setError(null);
          }}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className="field mono text-sm"
        />
        {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}
        <button className="link inline-flex items-center gap-1.5 disabled:opacity-40" disabled={!valor.trim()}>
          {boton} <IconArrow className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
