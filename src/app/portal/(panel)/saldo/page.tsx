import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AmountForm, BalanceCard, box, MovementsList } from "@/components/portal/Sencillito";
import SencillitoPay from "@/components/portal/SencillitoPay";
import { PortalApiError } from "@/lib/portal/auth";
import { formatClp } from "@/lib/portal/sales";
import { type Balance, getBalance, getMovements, getPaymentMethods, kushkiAllowed, type MethodQuote, METHOD_LABEL, type Movements, parseAmount } from "@/lib/portal/sencillito";
import { requireMe, SESSION_COOKIE } from "@/lib/portal/session";

// Oculta: no está en el menú y solo la ven los comercios de PORTAL_KUSHKI_MERCHANTS.
export const metadata: Metadata = { title: "Saldo Sencillito", robots: { index: false, follow: false } };

export default async function SaldoPage({ searchParams }: { searchParams: Promise<{ monto?: string | string[]; cursor?: string | string[] }> }) {
  const me = await requireMe();
  if (!kushkiAllowed(me.merchant.uuid)) notFound();
  const p = await searchParams;
  const cursor = typeof p.cursor === "string" ? p.cursor : undefined;
  const jwt = (await cookies()).get(SESSION_COOKIE)?.value ?? "";

  let data: [Balance, Movements] | null = null;
  let status = 0;
  try {
    data = await Promise.all([getBalance(jwt), getMovements(jwt, cursor)]);
  } catch (e) {
    status = e instanceof PortalApiError ? e.status : 0;
  }
  if (status === 401) redirect("/portal/ingresar");
  // Un cursor manipulado o vencido no tumba la página: se vuelve al inicio de los movimientos.
  if (status === 400 && cursor) redirect("/portal/saldo");
  const header = (
    <header>
      <h1 className="text-2xl font-bold text-mufin-ink">Saldo Punto Sencillito</h1>
      <p className="mt-1 text-sm text-muted">Carga saldo para pagar cuentas en tu Punto Sencillito y revisa cómo se ha usado.</p>
    </header>
  );
  if (status === 404) {
    return (
      <div className="space-y-6">
        {header}
        <p className={`${box} text-sm text-muted`}>Tu comercio no tiene Punto Sencillito.</p>
      </div>
    );
  }
  if (!data) redirect("/portal/mantencion");
  const [balance, movements] = data;

  const parsed = parseAmount(p.monto);
  const amount = parsed && "amount" in parsed ? parsed.amount : null;
  let methods: MethodQuote[] | null = null;
  let methodsStatus = 0;
  if (amount)
    methods = await getPaymentMethods(jwt, amount).catch((e) => {
      methodsStatus = e instanceof PortalApiError ? e.status : 0;
      return null;
    });
  if (methodsStatus === 401) redirect("/portal/ingresar");

  return (
    <div className="space-y-6">
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-start">
        <BalanceCard b={balance} />
        <section aria-labelledby="cargar" className={`${box} space-y-5`}>
          <h2 id="cargar" className="font-semibold text-mufin-ink">Cargar saldo</h2>
          <AmountForm value={typeof p.monto === "string" ? p.monto : ""} error={parsed && "error" in parsed ? parsed.error : null} />
          {amount &&
            (methods && methods.length > 0 ? (
              <SencillitoPay
                key={amount}
                amount={amount}
                idempotencyKey={crypto.randomUUID()}
                options={methods.map((m) => ({ method: m.method, label: METHOD_LABEL[m.method], surcharge: formatClp(m.surcharge), total: formatClp(m.total_amount) }))}
              />
            ) : (
              <p role="alert" className="text-sm text-warn-700">Los medios de pago no están disponibles en este momento.</p>
            ))}
        </section>
      </div>
      <MovementsList m={movements} older={movements.next_cursor ? `/portal/saldo?cursor=${encodeURIComponent(movements.next_cursor)}` : null} />
    </div>
  );
}
