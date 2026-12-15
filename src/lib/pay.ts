// Link de pago TUU de la deuda de cobranza (contrato: docs/portal/contratos.md §10).
// Páginas públicas, sin sesión: el uuid de la solicitud es la llave. Sin imports de next/* para probarlo con node --test.
import { PortalApiError, portalRequest } from "./portal/auth.ts";

export type PayStatus = "pending" | "paid" | "expired" | "canceled";
export type PublicRequest = {
  status: PayStatus;
  merchant_name: string;
  months: string[];
  months_text: string | null;
  installments: { product: string; number: number; of: number; amount: number }[];
  total: number;
  expires_at: string;
  paid_at: string | null;
  receipt: { transaction_id: string; invoice_folio: string | null } | null;
  environment: "test" | "prod";
};
export type IntentStatus = "created" | "pending" | "completed" | "failed" | "canceled" | "needs_review";
export type PayIntent = { status: IntentStatus; environment: "test" | "prod"; registered: boolean };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: PayStatus[] = ["pending", "paid", "expired", "canceled"];
const INTENT_STATUSES: IntentStatus[] = ["created", "pending", "completed", "failed", "canceled", "needs_review"];
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const malformed = () => new PortalApiError("NETWORK", 502);
// Tomahawk limita las consultas por IP. Todas salen del servidor web, así que la web se identifica con PAY_WEB_KEY y pasa la IP del comercio;
// sin la llave no se manda nada y Tomahawk cuenta la IP del servidor.
const fwd = (ip?: string | null): Record<string, string> => (process.env.PAY_WEB_KEY && ip ? { "x-dtex-web-key": process.env.PAY_WEB_KEY, "x-client-ip": ip } : {});
const path = (uuid: string, rest = "") => `/api/pay/v1/requests/${encodeURIComponent(uuid)}${rest}`;

export function checkRequest(r: unknown): PublicRequest {
  const x = r as PublicRequest;
  const ok =
    !!x && STATUSES.includes(x.status) && isStr(x.merchant_name) && Array.isArray(x.months) && x.months.every(isStr) &&
    (x.months_text === null || isStr(x.months_text)) && Array.isArray(x.installments) && x.installments.every((i) => isStr(i?.product) && isNum(i.number) && isNum(i.of) && isNum(i.amount)) &&
    isNum(x.total) && isStr(x.expires_at) && (x.paid_at === null || isStr(x.paid_at)) &&
    (x.receipt === null || (!!x.receipt && isStr(x.receipt.transaction_id) && (x.receipt.invoice_folio === null || isStr(x.receipt.invoice_folio)))) &&
    (x.environment === "test" || x.environment === "prod");
  if (!ok) throw malformed();
  return x;
}

/** null si no existe, venció del todo o el uuid es inválido: la página dice lo mismo en todos los casos. */
export async function getRequest(uuid: string, ip?: string | null): Promise<PublicRequest | null> {
  if (!UUID.test(uuid)) return null;
  try {
    return checkRequest(await portalRequest<unknown>(path(uuid), { headers: fwd(ip) }));
  } catch (e) {
    if (e instanceof PortalApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function getPayIntent(uuid: string, intentId: string, ip?: string | null): Promise<PayIntent | null> {
  if (!UUID.test(uuid) || !UUID.test(intentId)) return null;
  try {
    const i = await portalRequest<PayIntent>(path(uuid, `/intents/${encodeURIComponent(intentId)}`), { headers: fwd(ip) });
    if (!i || !INTENT_STATUSES.includes(i.status) || (i.environment !== "test" && i.environment !== "prod") || typeof i.registered !== "boolean") throw malformed();
    return i;
  } catch (e) {
    if (e instanceof PortalApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

// Integración visto en pruebas reales: https://payment.haulmer.dev/secure/payment-intent/<id>.
// ponytail: producción no está documentada; payment.haulmer.com es lo probable, tomahawk_8 lo confirma con credenciales prod.
// No se cruza con environment: hoy dtex.cl atiende links de prueba y reales a la vez.
const TUU_ROOTS = ["payment.haulmer.dev", "payment.haulmer.com"];

/** Solo https y un host de TUU: un Tomahawk comprometido o mal configurado no puede mandar al comercio a otro sitio. */
export function isTuuCheckoutUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.protocol === "https:" && TUU_ROOTS.includes(u.hostname);
}

export const PAY_ERROR = "No pudimos iniciar el pago. Intenta de nuevo en unos minutos.";
export const TOO_MANY = "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
/** Texto de la página cuando Tomahawk falla o limita: el comercio sigue dentro de /pay. */
export const loadError = (e: unknown) => (e instanceof PortalApiError && e.status === 429 ? TOO_MANY : PAY_ERROR);
export const NOT_PAYABLE = "Este cobro ya no está vigente. Pide un link nuevo a MUFIN.";

export async function startPayment(uuid: string, key: string, ip?: string | null): Promise<{ url: string } | { error: string }> {
  if (!UUID.test(uuid) || !UUID.test(key)) return { error: PAY_ERROR };
  try {
    const r = await portalRequest<{ intent_id: string; checkout_url: string }>(path(uuid, "/intents"), {
      method: "POST",
      body: JSON.stringify({ idempotency_key: key }),
      headers: fwd(ip),
    });
    if (!isStr(r?.checkout_url) || !isTuuCheckoutUrl(r.checkout_url)) return { error: PAY_ERROR };
    return { url: r.checkout_url };
  } catch (e) {
    if (e instanceof PortalApiError && (e.status === 409 || e.status === 404)) return { error: NOT_PAYABLE };
    if (e instanceof PortalApiError && e.status === 429) return { error: TOO_MANY };
    return { error: PAY_ERROR };
  }
}

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
/** "2026-10" → "Octubre 2026". */
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? m} ${m.slice(0, 4)}`;

/** Vista de la vuelta de TUU: el estado sale de Tomahawk, nunca de la URL. */
export function intentView(i: PayIntent): { tone: "ok" | "test" | "wait" | "error"; title: string; note: string } {
  if (i.status === "needs_review") return { tone: i.environment === "test" ? "test" : "ok", title: "Recibimos tu pago", note: "MUFIN lo revisará y te contactará si hace falta." };
  if (i.status === "completed") {
    if (i.environment === "test") return { tone: "test", title: "Pago de prueba aprobado", note: "Fue un pago de prueba: no se cobró dinero real." };
    return { tone: "ok", title: "Pago recibido", note: "Gracias. Registramos tu pago y te enviaremos la factura por correo." };
  }
  if (i.status === "failed") return { tone: "error", title: "El pago no se completó", note: "No se cobró nada. Puedes intentarlo de nuevo desde el link." };
  if (i.status === "canceled") return { tone: "error", title: "Cancelaste el pago", note: "No se cobró nada. Puedes intentarlo de nuevo desde el link." };
  return { tone: "wait", title: "Estamos confirmando tu pago", note: "TUU todavía no nos confirma el resultado. Vuelve a consultar en un momento." };
}
