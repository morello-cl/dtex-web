import type { Metadata } from "next";
import { headers } from "next/headers";
import PayButton from "@/components/pay/PayButton";
import { formatClp } from "@/lib/portal/sales";
import { getRequest, loadError, monthLabel, NOT_PAYABLE, type PublicRequest } from "@/lib/pay";

export const metadata: Metadata = { title: "Pago de mensualidad" };

const card = "rounded-2xl border border-mufin-border bg-white p-5";
const date = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" });

export default async function PayPage({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  let r: PublicRequest | null;
  try {
    r = await getRequest(uuid, (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim());
  } catch (e) {
    return (
      <div className={card}>
        <h1 className="text-xl font-bold">No pudimos cargar el pago</h1>
        <p className="mt-2 text-sm text-muted">{loadError(e)}</p>
      </div>
    );
  }
  // Inexistente, vencido o anulado: el mismo mensaje, para no revelar si el link existió.
  if (!r || r.status === "expired" || r.status === "canceled") {
    return (
      <div className={card}>
        <h1 className="text-xl font-bold">Este link de pago no está vigente</h1>
        <p className="mt-2 text-sm text-muted">{NOT_PAYABLE}</p>
      </div>
    );
  }
  const test = r.environment === "test" && (
    <p className="rounded-xl bg-warn-50 px-4 py-2 text-sm text-warn-700">Modo de prueba: no se cobra dinero real.</p>
  );
  return (
    <div className={`${card} space-y-5`}>
      {test}
      <div>
        <p className="text-sm text-muted">{r.merchant_name}</p>
        <h1 className="mt-1 text-xl font-bold">{r.status === "paid" ? "Este cobro ya está pagado" : "Pago de tu mensualidad DTEx®"}</h1>
      </div>
      <dl className="divide-y divide-mufin-border text-sm">
        {r.months.length > 0 && (
          <div className="py-2">
            <dt>Mensualidad{r.months.length > 1 ? "es" : ""}</dt>
            <dd className="text-muted">{r.months_text || r.months.map(monthLabel).join(", ")}</dd>
          </div>
        )}
        {r.installments.map((i) => (
          <div key={`${i.product}-${i.number}`} className="flex justify-between gap-3 py-2">
            <dt>Cuota {i.number}/{i.of} {i.product}</dt>
            <dd className="tabular-nums">{formatClp(i.amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 pt-3 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatClp(r.total)}</dd>
        </div>
      </dl>
      {r.status === "paid" ? (
        <p className="rounded-xl bg-accent-50 px-4 py-3 text-sm text-accent-600" role="status">
          {r.paid_at ? `Pagado el ${date(r.paid_at)}` : "Pagado"}
          {r.receipt?.invoice_folio ? `. Factura N° ${r.receipt.invoice_folio}` : ""}
          {r.receipt ? `. Transacción ${r.receipt.transaction_id}` : ""}.
        </p>
      ) : (
        <>
          <PayButton uuid={uuid} idempotencyKey={crypto.randomUUID()} label={`Pagar ${formatClp(r.total)} con tarjeta`} />
          <p className="text-center text-xs text-muted">Vigente hasta el {date(r.expires_at)}. Te llevaremos a la página segura de TUU.</p>
        </>
      )}
    </div>
  );
}
