"use client";
import { useEffect, useMemo, useState } from "react";
import { Keypair, Transaction } from "@solana/web3.js";
import { encodeURL } from "@solana/pay";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import QRCode from "qrcode";
import { IconCheck } from "@/components/Icons";

type Props = { store: string; customer: string; owedUsdc: number; owedPesos: number };

export function PayFiado({ store, customer, owedUsdc, owedPesos }: Props) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [status, setStatus] = useState<"idle" | "sending" | "waiting" | "paid" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const reference = useMemo(() => Keypair.generate().publicKey, []);
  const apiPath = useMemo(() => {
    const q = new URLSearchParams({ store, customer, amount: owedUsdc.toFixed(6), reference: reference.toBase58() });
    return `/api/pay/fiado?${q}`;
  }, [store, customer, owedUsdc, reference]);

  const solanaUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return encodeURL({ link: new URL(apiPath, window.location.origin) }).toString();
  }, [apiPath]);

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad/i.test(navigator.userAgent));
    if (solanaUrl) QRCode.toDataURL(solanaUrl, { width: 320, margin: 1 }).then(setQr);
  }, [solanaUrl]);

  // Espera la transacción por su reference (sirve para la wallet del escritorio y para el QR/link).
  useEffect(() => {
    if (status === "paid") return;
    const id = setInterval(async () => {
      const r = await fetch(`/api/pay/status?reference=${reference.toBase58()}`).then((r) => r.json());
      if (r.paid) {
        setStatus("paid");
        clearInterval(id);
      }
    }, 2500);
    return () => clearInterval(id);
  }, [reference, status]);

  async function payWithWallet() {
    if (!publicKey) return;
    setError(null);
    setStatus("sending");
    try {
      const res = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: publicKey.toBase58() }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      const tx = Transaction.from(Buffer.from(res.transaction, "base64"));
      await sendTransaction(tx, connection);
      setStatus("waiting");
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (status === "paid") {
    return (
      <div className="card space-y-3 text-center">
        <IconCheck className="mx-auto h-12 w-12 text-[color:var(--ok-dot)]" />
        <p className="display text-4xl">Pago recibido.</p>
        <p className="text-[color:var(--muted)]">Gracias. Tu reputación ya se actualizó.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isMobile ? (
        <a className="btn" href={solanaUrl}>
          Pagar ${owedPesos} con mi wallet
        </a>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="card flex flex-col gap-4">
            <p className="eyebrow">Con tu wallet</p>
            <p className="text-sm text-[color:var(--muted)]">Conecta Phantom o Solflare en este navegador.</p>
            <div className="mt-auto space-y-3">
              <WalletMultiButton />
              <button className="btn" disabled={!publicKey || status === "sending"} onClick={payWithWallet}>
                {status === "sending" ? "Firmando…" : `Pagar $${owedPesos}`}
              </button>
            </div>
          </div>
          <div className="card flex flex-col items-center gap-4 text-center">
            <p className="eyebrow self-start">Desde tu celular</p>
            {qr && <img src={qr} alt="QR de Solana Pay" className="w-44 rounded-xl bg-white p-2" />}
            <p className="mono text-[11px] uppercase text-[color:var(--muted)]">Escanea con tu wallet</p>
          </div>
        </div>
      )}
      {status === "waiting" && (
        <p className="flex items-center justify-center gap-2 text-[color:var(--muted)]">
          <span className="pill pill-warn">
            <span className="dot dot-live" /> Confirmando en Solana…
          </span>
        </p>
      )}
      {error && <p className="text-center text-[color:var(--bad)]">{error}</p>}
    </div>
  );
}
