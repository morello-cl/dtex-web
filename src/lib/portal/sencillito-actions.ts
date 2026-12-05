"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireMe, SESSION_COOKIE } from "./session";
import { EXPIRED_ERROR, kushkiAllowed, METHOD_LABEL, type Method, parseAmount, startTopUp } from "./sencillito";

// key: la clave en uso, o una nueva si el intento ya no se puede pagar (con la misma, tomahawk devolvería ese intento).
export type PayState = { error: string | null; key?: string };

// Todo se vuelve a validar aquí: el formulario se puede manipular.
// redirect() lanza internamente: siempre fuera de los try/catch.
export async function payTopUpAction(_prev: PayState, fd: FormData): Promise<PayState> {
  const me = await requireMe();
  if (!kushkiAllowed(me.merchant.uuid)) return { error: "Esta página no está disponible." };
  const parsed = parseAmount(String(fd.get("amount") ?? ""));
  const method = String(fd.get("method") ?? "");
  const key = String(fd.get("key") ?? "");
  if (!parsed || "error" in parsed) return { error: parsed?.error ?? "Ingresa el monto a cargar." };
  if (!Object.hasOwn(METHOD_LABEL, method)) return { error: "Elige un medio de pago." };
  if (!/^[0-9a-f-]{36}$/i.test(key)) return { error: "Vuelve a elegir el medio de pago." };
  const jwt = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const r = await startTopUp(jwt, parsed.amount, method as Method, key);
  if ("error" in r) return { error: r.error, key: r.error === EXPIRED_ERROR ? crypto.randomUUID() : key };
  redirect(r.url);
}
