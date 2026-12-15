import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getPayIntent, intentView, loadError, type PayIntent } from "@/lib/pay";

export const metadata: Metadata = { title: "Resultado del pago" };

const TONE = { ok: "bg-accent-50 text-accent-600", test: "bg-warn-50 text-warn-700", error: "bg-warn-50 text-warn-700", wait: "bg-white text-mufin-ink" };
const btn = "inline-block rounded-xl px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

// El estado sale siempre de Tomahawk: los parámetros que TUU agregue a la URL se ignoran.
export default async function PayStatusPage({ params }: { params: Promise<{ uuid: string; intent_id: string }> }) {
  const { uuid, intent_id } = await params;
  let i: PayIntent | null;
  try {
    i = await getPayIntent(uuid, intent_id, (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim());
  } catch (e) {
    return (
      <div className="rounded-2xl border border-mufin-border bg-white p-5" role="status">
        <h1 className="text-xl font-bold">No pudimos consultar el pago</h1>
        <p className="mt-2 text-sm text-muted">{loadError(e)} Si ya pagaste, no vuelvas a pagar: el cobro se confirma solo.</p>
        <Link href={`/pay/${encodeURIComponent(uuid)}/status/${encodeURIComponent(intent_id)}`} className={`${btn} mt-4 border border-brand-700 text-brand-700`}>Volver a consultar</Link>
      </div>
    );
  }
  const back = `/pay/${encodeURIComponent(uuid)}`;
  if (!i) {
    return (
      <div className="rounded-2xl border border-mufin-border bg-white p-5">
        <h1 className="text-xl font-bold">No encontramos este pago</h1>
      </div>
    );
  }
  const v = intentView(i);
  return (
    <div className={`space-y-4 rounded-2xl border border-mufin-border p-5 ${TONE[v.tone]}`} role="status">
      <h1 className="text-xl font-bold">{v.title}</h1>
      <p className="text-sm">{v.note}</p>
      <div className="flex flex-wrap gap-3">
        {v.tone === "wait" && <Link href={`${back}/status/${encodeURIComponent(intent_id)}`} className={`${btn} border border-brand-700 text-brand-700`}>Volver a consultar</Link>}
        <Link href={back} className={`${btn} bg-brand-700 text-white`}>{v.tone === "error" ? "Intentar de nuevo" : "Ver el detalle"}</Link>
      </div>
    </div>
  );
}
