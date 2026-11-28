import Link from "next/link";

/** Estado vacío / error de página completa. */
export function Aviso({ eyebrow, titulo, texto }: { eyebrow: string; titulo: string; texto?: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-6 py-10 text-center">
      <p className="eyebrow eyebrow-muted">{eyebrow}</p>
      <h1 className="display text-5xl sm:text-6xl">{titulo}</h1>
      {texto && <p className="text-[color:var(--muted)]">{texto}</p>}
      <Link href="/" className="btn btn-ghost !w-auto">
        Volver al inicio
      </Link>
    </div>
  );
}
