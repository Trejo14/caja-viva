import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { Providers } from "@/components/Providers";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500"] });

const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER || "devnet";

export const metadata: Metadata = {
  title: "Caja Viva",
  description: "Caja registradora por voz y libreta del fiado on-chain para tienditas.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <Providers>
          <header className="sticky top-0 z-20 border-b border-[color:var(--oat-line)] bg-white/90 backdrop-blur">
            <div className="mx-auto flex h-[54px] max-w-5xl items-center justify-between px-4 sm:px-6">
              <Link href="/" className="flex items-center gap-2">
                <img src="/icon.svg" alt="" className="h-7 w-7" />
                <span className="text-[17px] font-semibold tracking-tight">Caja Viva</span>
              </Link>
              <nav className="flex items-center gap-5 text-sm font-medium">
                <a href="https://github.com/Trejo14/caja-viva" target="_blank" className="hidden hover:opacity-60 sm:inline">
                  Código
                </a>
                <span className="pill pill-muted">
                  <span className="dot dot-live" />
                  {CLUSTER}
                </span>
              </nav>
            </div>
          </header>
          <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">{children}</main>
          <footer className="border-t border-[color:var(--oat-line)]">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-[color:var(--muted)] sm:px-6">
              <span>Caja Viva · Hecho para la tiendita de la esquina</span>
              <span className="mono text-xs uppercase">Solana Pay · USDC · {CLUSTER}</span>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
