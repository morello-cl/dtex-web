import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { box, focus } from "@/components/portal/Sencillito";
import { PortalApiError } from "@/lib/portal/auth";
import { formatClp } from "@/lib/portal/sales";
import { getIntent, type Intent, intentView, kushkiAllowed, METHOD_LABEL } from "@/lib/portal/sencillito";
import { requireMe, SESSION_COOKIE } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Pago de saldo Sencillito", robots: { index: false, follow: false } };

const TONE = { ok: "bg-accent-50 text-accent-600", test: "bg-warn-50 text-warn-700", error: "bg-warn-50 text-warn-700", wait: "bg-mufin-bg text-mufin-ink" };

// El estado sale siempre de tomahawk: los parámetros que agregue Kushki o Mercado Pago a la URL se ignoran.
export default async function PagoPage({ params }: { params: Promise<{ uuid: string }> }) {
  const me = await requireMe();
  if (!kushkiAllowed(me.merchant.uuid)) notFound();
  const { uuid } = await params;
  const jwt = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  let intent: Intent | null = null;
  let status = 0;
  // Un uuid mal formado o un 400 se tratan como pago inexistente, no como servicio caído.
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) status = 404;
  else
    try {
      intent = await getIntent(jwt, uuid);
    } catch (e) {
      status = e instanceof PortalApiError ? e.status : 0;
    }
  if (status === 401) redirect("/portal/ingresar");
  if (!intent && status !== 404 && status !== 400) redirect("/portal/mantencion");

  const back = (
    <Link href="/portal/saldo" className={`inline-block rounded-xl bg-mufin-700 px-4 py-2.5 font-semibold text-white ${focus}`}>
      Volver a mi saldo
    </Link>
  );
  if (!intent) {
    return (
      <div className={`${box} max-w-lg space-y-4`}>
        <h1 className="text-xl font-bold text-mufin-ink">No encontramos este pago.</h1>
        {back}
      </div>
    );
  }
  const v = intentView(intent);
  const rows = [
    { label: "Monto a cargar", value: formatClp(intent.amount) },
    ...(intent.method ? [{ label: "Medio", value: METHOD_LABEL[intent.method] }] : []),
    ...(intent.surcharge !== null ? [{ label: "Recargo", value: formatClp(intent.surcharge) }] : []),
    ...(intent.total_amount !== null ? [{ label: "Total pagado", value: formatClp(intent.total_amount) }] : []),
  ];
  return (
    <div className={`${box} max-w-lg space-y-4`}>
      <div className={`rounded-xl p-4 ${TONE[v.tone]}`} role="status">
        <h1 className="text-xl font-bold">{v.title}</h1>
        <p className="mt-1 text-sm">{v.note}</p>
      </div>
      <dl className="space-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3">
            <dt className="text-muted">{r.label}</dt>
            <dd className="tabular-nums text-mufin-ink">{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-3">
        {v.tone === "wait" && (
          <Link href={`/portal/saldo/pago/${encodeURIComponent(intent.uuid)}`} className={`inline-block rounded-xl border border-mufin-700 px-4 py-2.5 font-semibold text-mufin-700 ${focus}`}>
            Volver a consultar
          </Link>
        )}
        {back}
      </div>
    </div>
  );
}
