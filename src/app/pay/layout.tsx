import type { Metadata } from "next";
import Logo from "@/components/Logo";

// Link de pago de la mensualidad: público, sin índice y fuera de los menús.
export const metadata: Metadata = {
  title: { default: "Pago de mensualidad", template: "%s | MUFIN" },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: { title: "Pago de mensualidad DTEx®", description: "Revisa lo que debes y paga con tarjeta.", siteName: "MUFIN", locale: "es_CL", type: "website" },
};

export default function PayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-mufin-bg px-4 py-8 text-mufin-ink">
      <Logo height={26} priority />
      <main className="mt-6 w-full max-w-md">{children}</main>
      <p className="mt-8 text-center text-xs text-muted">MUFIN SpA · Pago procesado por TUU</p>
    </div>
  );
}
