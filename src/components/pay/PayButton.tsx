"use client";

import { useActionState } from "react";
import { payAction, type PayState } from "@/lib/pay-actions";

export default function PayButton({ uuid, idempotencyKey, label }: { uuid: string; idempotencyKey: string; label: string }) {
  const [state, run, pending] = useActionState<PayState, FormData>(payAction.bind(null, uuid), { error: null });
  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="key" value={idempotencyKey} />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-brand-700 px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:opacity-60"
      >
        {pending ? "Abriendo TUU…" : label}
      </button>
      {state.error && <p role="alert" className="rounded-xl bg-warn-50 px-4 py-3 text-sm text-warn-700">{state.error}</p>}
    </form>
  );
}
