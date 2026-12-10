"use client";

import { useActionState } from "react";
import { payTopUpAction, type PayState } from "@/lib/portal/sencillito-actions";

type Option = { method: string; label: string; surcharge: string; total: string };
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mufin-700";

export default function SencillitoPay({ amount, idempotencyKey, options }: { amount: number; idempotencyKey: string; options: Option[] }) {
  const [state, action, pending] = useActionState<PayState, FormData>(payTopUpAction, { error: null });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="key" value={state.key ?? idempotencyKey} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-mufin-ink">Medio de pago</legend>
        <div className="space-y-2">
          {options.map((o, i) => (
            <label key={o.method} className="flex cursor-pointer items-center gap-3 rounded-xl border border-mufin-border bg-white p-3 has-checked:border-mufin-700 has-checked:bg-mufin-bg">
              <input type="radio" name="method" value={o.method} defaultChecked={i === 0} required className="accent-mufin-700" />
              <span className="min-w-0 flex-1 font-medium text-mufin-ink">{o.label}</span>
              <span className="text-right text-sm tabular-nums">
                <span className="block text-muted">Recargo {o.surcharge}</span>
                <span className="block font-semibold text-mufin-ink">Total {o.total}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {state.error && (
        <p role="alert" className="rounded-xl bg-warn-50 p-3 text-sm text-warn-700">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`w-full rounded-xl bg-mufin-700 px-4 py-3 font-semibold text-white disabled:opacity-50 sm:w-auto ${focus}`}>
        {pending ? "Abriendo el pago…" : "Pagar"}
      </button>
      {options.some((o) => o.method === "apple_pay") && <p className="text-xs text-muted">Apple Pay funciona en Safari, en dispositivos Apple.</p>}
    </form>
  );
}
