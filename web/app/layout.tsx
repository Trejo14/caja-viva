import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Caja Viva",
  description: "Caja registradora por voz y libreta del fiado on-chain para tienditas.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b1020" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body className="min-h-screen">
        <Providers>
          <main className="mx-auto max-w-lg px-4 py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
