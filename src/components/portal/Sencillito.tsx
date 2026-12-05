import Link from "next/link";
import { formatClp } from "@/lib/portal/sales";
import { type Balance, MAX_TOP_UP, MIN_TOP_UP, movementLabel, type Movements } from "@/lib/portal/sencillito";

export const box = "rounded-2xl border border-mufin-border bg-white p-5";
export const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mufin-700";
const when = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santiago" });

export function BalanceCard({ b }: { b: Balance }) {
  const rows = [
    { label: "Línea de crédito", value: b.credit_line },
    ...(b.debt ? [{ label: "Deuda", value: b.debt }] : []),
    ...(b.balance_in_favor ? [{ label: "Saldo a favor", value: b.balance_in_favor }] : []),
  ];
  return (
    <section aria-labelledby="disp" className={box}>
      <h2 id="disp" className="text-sm text-muted">Disponible</h2>
      <p className="mt-1 text-3xl font-bold text-mufin-ink tabular-nums">{formatClp(b.available)}</p>
      <dl className="mt-3 space-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3">
            <dt className="text-muted">{r.label}</dt>
            <dd className="tabular-nums text-mufin-ink">{formatClp(r.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function AmountForm({ value, error }: { value: string; error: string | null }) {
  return (
    <form method="get" className="space-y-2">
      <label htmlFor="monto" className="block text-sm font-medium text-mufin-ink">
        Monto a cargar
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="monto"
          name="monto"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={value}
          placeholder="20.000"
          aria-describedby={error ? "monto-ayuda monto-error" : "monto-ayuda"}
          aria-invalid={error ? true : undefined}
          className={`min-w-0 flex-1 rounded-xl border border-mufin-border px-3 py-2.5 text-base tabular-nums ${focus}`}
        />
        <button type="submit" className={`rounded-xl border border-mufin-700 px-4 py-2.5 font-semibold text-mufin-700 hover:bg-mufin-bg ${focus}`}>
          Ver medios de pago
        </button>
      </div>
      <p id="monto-ayuda" className="text-xs text-muted">
        Mínimo {formatClp(MIN_TOP_UP)}, máximo {formatClp(MAX_TOP_UP)}. El recargo del medio de pago se suma al monto; a tu saldo se abona el monto completo.
      </p>
      {error && (
        <p id="monto-error" role="alert" className="text-sm text-warn-700">
          {error}
        </p>
      )}
    </form>
  );
}

export function MovementsList({ m, older }: { m: Movements; older: string | null }) {
  return (
    <section aria-labelledby="movs" className={box}>
      <h2 id="movs" className="font-semibold text-mufin-ink">Movimientos</h2>
      {m.items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Aún no tienes movimientos.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead className="sr-only">
            <tr>
              <th>Fecha y detalle</th>
              <th>Monto</th>
              <th>Saldo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mufin-border">
            {m.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2.5 pr-3">
                  <span className="block font-medium text-mufin-ink">{movementLabel(i.type)}</span>
                  <span className="block text-xs text-muted">{when.format(new Date(i.created_at))}</span>
                </td>
                <td className={`py-2.5 text-right font-medium tabular-nums ${i.sign > 0 ? "text-accent-600" : "text-mufin-ink"}`}>
                  {i.sign > 0 ? "+" : "−"}
                  {formatClp(i.amount)}
                </td>
                <td className="hidden py-2.5 pl-3 text-right text-muted tabular-nums sm:table-cell">saldo {formatClp(i.balance_after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {older && (
        <Link href={older} className={`mt-3 inline-block text-sm font-semibold text-mufin-700 ${focus}`}>
          Ver movimientos anteriores
        </Link>
      )}
    </section>
  );
}
