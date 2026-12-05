// Saldo Punto Sencillito y su carga por Kushki o Mercado Pago (contrato:
// docs/portal/contratos.md §8). Tomahawk calcula recargos y totales; la web solo
// los muestra. Sin imports de next/*.
import { PortalApiError, portalRequest } from "./auth.ts";
import { formatClp } from "./sales.ts";

export type Method = "debit" | "credit" | "apple_pay" | "transfer" | "mercadopago";
export type Balance = { credit_line: number; debt: number; available: number; balance_in_favor: number };
export type Movement = { id: string; type: string; amount: number; sign: 1 | -1; balance_before: number; balance_after: number; created_at: string; reference: string | null };
export type Movements = { items: Movement[]; next_cursor: string | null };
export type MethodQuote = { method: Method; surcharge: number; total_amount: number };
type Status = "created" | "pending" | "approved" | "declined" | "expired";
export type Intent = {
  uuid: string;
  purpose: string;
  amount: number;
  method: Method | null;
  surcharge: number | null;
  total_amount: number | null;
  status: Status;
  environment: "uat" | "prod";
  credited: boolean;
  credited_at: string | null;
  created_at: string;
  expires_at: string;
};

export const MIN_TOP_UP = 10_000;
export const MAX_TOP_UP = 5_000_000;

export const METHOD_LABEL: Record<Method, string> = {
  debit: "Débito (Webpay)",
  credit: "Crédito",
  apple_pay: "Apple Pay",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
};
const STATUSES: Status[] = ["created", "pending", "approved", "declined", "expired"];

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";
const optNum = (v: unknown) => v === null || num(v);
const date = (v: unknown) => str(v) && !Number.isNaN(Date.parse(v));
const isMethod = (v: unknown): v is Method => str(v) && Object.hasOwn(METHOD_LABEL, v);
const malformed = () => new PortalApiError("NETWORK", 502);
const auth = (jwt: string) => ({ "x-token-dtex": jwt });
const T = () => AbortSignal.timeout(8000);
const post = <R>(jwt: string, path: string, body: unknown) =>
  portalRequest<R>(path, { method: "POST", headers: auth(jwt), body: JSON.stringify(body), signal: T() });
const get = <R>(jwt: string, path: string) => portalRequest<R>(path, { headers: auth(jwt), signal: T() });

export async function getBalance(jwt: string): Promise<Balance> {
  const b = await get<Balance>(jwt, "/api/portal/v1/sencillito/balance");
  if (![b?.credit_line, b?.debt, b?.available, b?.balance_in_favor].every(num)) throw malformed();
  return b;
}

export async function getMovements(jwt: string, cursor?: string): Promise<Movements> {
  const q = new URLSearchParams({ limit: "50" });
  if (cursor) q.set("cursor", cursor);
  const m = await get<Movements>(jwt, `/api/portal/v1/sencillito/movements?${q}`);
  const ok =
    Array.isArray(m?.items) &&
    (m.next_cursor === null || str(m.next_cursor)) &&
    m.items.every(
      (i) =>
        str(i?.id) && str(i.type) && [i.amount, i.balance_before, i.balance_after].every(num) && (i.sign === 1 || i.sign === -1) && date(i.created_at) && (i.reference === null || str(i.reference)),
    );
  if (!ok) throw malformed();
  return m;
}

export async function getPaymentMethods(jwt: string, amount: number): Promise<MethodQuote[]> {
  const q = new URLSearchParams({ purpose: "sencillito_top_up", amount: String(amount) });
  const r = await get<{ amount: number; methods: MethodQuote[] }>(jwt, `/api/portal/v1/payment_methods?${q}`);
  if (!Array.isArray(r?.methods) || !r.methods.every((m) => isMethod(m?.method) && num(m.surcharge) && num(m.total_amount))) throw malformed();
  return r.methods;
}

export async function createTopUp(jwt: string, amount: number, idempotencyKey: string): Promise<{ uuid: string }> {
  const i = await post<Intent>(jwt, "/api/portal/v1/sencillito/top_ups", { amount, idempotency_key: idempotencyKey });
  if (!str(i?.uuid)) throw malformed();
  return { uuid: i.uuid };
}

export async function checkout(jwt: string, uuid: string, method: Method): Promise<{ checkout_url: string; total_amount: number }> {
  const c = await post<{ checkout_url: string; total_amount: number }>(jwt, `/api/portal/v1/payment_intents/${encodeURIComponent(uuid)}/checkout`, { method });
  if (!str(c?.checkout_url) || !num(c.total_amount)) throw malformed();
  return c;
}

export async function getIntent(jwt: string, uuid: string): Promise<Intent> {
  const i = await get<Intent>(jwt, `/api/portal/v1/payment_intents/${encodeURIComponent(uuid)}`);
  const ok =
    str(i?.uuid) &&
    i.purpose === "sencillito_top_up" &&
    num(i.amount) &&
    (i.method === null || isMethod(i.method)) &&
    optNum(i.surcharge) &&
    optNum(i.total_amount) &&
    STATUSES.includes(i.status) &&
    (i.environment === "uat" || i.environment === "prod") &&
    typeof i.credited === "boolean";
  if (!ok) throw malformed();
  return i;
}

/** Solo https y un host que corresponde al medio: así un Tomahawk comprometido o mal configurado no manda al comercio a otro sitio. */
export function isCheckoutUrl(url: string, method: Method): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const roots = method === "mercadopago" ? ["mercadopago.cl", "mercadopago.com"] : ["kushkipagos.com"];
  return roots.some((r) => u.hostname === r || u.hostname.endsWith(`.${r}`));
}

export function parseAmount(raw: string | string[] | undefined): { amount: number } | { error: string } | null {
  if (raw === undefined || raw === "") return null;
  const t = typeof raw === "string" ? raw.trim() : "";
  // Puntos solo como separador de miles: "50000.00" no puede leerse como 5.000.000.
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(t)) return { error: "Ingresa un monto en pesos, sin decimales." };
  const amount = Number(t.replace(/\./g, ""));
  if (amount < MIN_TOP_UP) return { error: `El monto mínimo es ${formatClp(MIN_TOP_UP)}.` };
  if (amount > MAX_TOP_UP) return { error: `El monto máximo es ${formatClp(MAX_TOP_UP)}.` };
  return { amount };
}

export function kushkiAllowed(merchantUuid: string, list = process.env.PORTAL_KUSHKI_MERCHANTS): boolean {
  if (!merchantUuid || !list) return false;
  return list.split(",").some((m) => m.trim() === merchantUuid);
}

const MOVEMENTS: Record<string, string> = {
  deposito_comercio: "Carga de saldo",
  recarga: "Recarga",
  pago_cuenta: "Pago de cuenta",
  credito_bienvenida: "Crédito de bienvenida",
  credito_bienvenida_descuento: "Descuento del crédito de bienvenida",
  asignacion_credito: "Asignación de crédito",
};

export function movementLabel(type: string): string {
  if (Object.hasOwn(MOVEMENTS, type)) return MOVEMENTS[type];
  const t = type.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function intentView(i: Intent): { tone: "ok" | "test" | "error" | "wait"; title: string; note: string } {
  if (i.status === "approved") {
    if (i.environment !== "prod") return { tone: "test", title: "Pago de prueba", note: "Pago de prueba: no se acreditó saldo." };
    if (!i.credited) return { tone: "wait", title: "Pago aprobado", note: "Estamos acreditando tu saldo. Vuelve a consultar en un momento." };
    return { tone: "ok", title: "Carga aprobada", note: `Se acreditaron ${formatClp(i.amount)} a tu saldo.` };
  }
  if (i.status === "declined") return { tone: "error", title: "Pago rechazado", note: "No se hizo ningún cargo. Puedes intentarlo de nuevo con otro medio." };
  if (i.status === "expired") return { tone: "error", title: "El pago venció", note: "Pasaron más de 30 minutos sin completar el pago. Vuelve a cargar saldo." };
  return { tone: "wait", title: "Estamos confirmando tu pago", note: "Puede tardar unos minutos. Vuelve a consultar en un momento." };
}

// También cubre un intento ya pagado al que se vuelve con «atrás»: tomahawk responde el mismo 409.
export const EXPIRED_ERROR = "Este pago ya no se puede usar. Vuelve a elegir el medio de pago.";

export function topUpError(e: unknown): string {
  if (e instanceof PortalApiError && e.status === 409 && e.code === "INTENT_NOT_PAYABLE") return EXPIRED_ERROR;
  if (e instanceof PortalApiError && e.status === 400 && e.code === "VALIDATION_ERROR")
    return `El monto debe estar entre ${formatClp(MIN_TOP_UP)} y ${formatClp(MAX_TOP_UP)}.`;
  return "No pudimos iniciar el pago. Intenta de nuevo en unos minutos.";
}

export async function startTopUp(jwt: string, amount: number, method: Method, key: string): Promise<{ url: string } | { error: string }> {
  try {
    const { uuid } = await createTopUp(jwt, amount, key);
    const { checkout_url } = await checkout(jwt, uuid, method);
    if (!isCheckoutUrl(checkout_url, method)) return { error: topUpError(null) };
    return { url: checkout_url };
  } catch (e) {
    return { error: topUpError(e) };
  }
}
