export type EstadoFiado = "al-corriente" | "pendiente" | "vencido";

/** Estado de una cuenta de fiado según si debe y la fecha de vencimiento (segundos unix). */
export function estadoDe(debe: boolean, dueTs: number, ahora = Date.now() / 1000): EstadoFiado {
  if (!debe) return "al-corriente";
  return dueTs > 0 && dueTs < ahora ? "vencido" : "pendiente";
}

const ESTILO: Record<EstadoFiado, [string, string]> = {
  "al-corriente": ["pill-ok", "Al corriente"],
  pendiente: ["pill-warn", "Pendiente"],
  vencido: ["pill-bad", "Vencido"],
};

export function Estado({ estado }: { estado: EstadoFiado }) {
  const [cls, label] = ESTILO[estado];
  return (
    <span className={`pill ${cls}`}>
      <span className="dot" />
      {label}
    </span>
  );
}
