import assert from "node:assert/strict";
import test from "node:test";
import { PortalApiError } from "./auth.ts";
import {
  checkout,
  createTopUp,
  getBalance,
  getIntent,
  getMovements,
  getPaymentMethods,
  intentView,
  isCheckoutUrl,
  kushkiAllowed,
  movementLabel,
  parseAmount,
  startTopUp,
  topUpError,
  type Intent,
} from "./sencillito.ts";

const ok = (data: unknown, status = 200) => async () => new Response(JSON.stringify({ error: false, message: null, data }), { status });
const fail = (status: number, message: string, data: unknown = null) => async () => new Response(JSON.stringify({ error: true, message, data }), { status });

const balance = { credit_line: 100000, debt: 0, available: 123456, balance_in_favor: 23456 };
const mov = { id: "1", type: "deposito_comercio", amount: 20000, sign: 1, balance_before: 103456, balance_after: 123456, created_at: "2026-11-25T15:00:00Z", reference: null };
const intent = (over: Partial<Intent> = {}): Intent => ({
  uuid: "i-1", purpose: "sencillito_top_up", amount: 20000, method: "debit", surcharge: 357, total_amount: 20357,
  status: "approved", environment: "prod", credited: true, credited_at: "2026-11-25T15:01:00Z",
  created_at: "2026-11-25T15:00:00Z", expires_at: "2026-11-25T15:30:00Z", ...over,
});
const url = (f: { mock: { calls: { arguments: unknown[] }[] } }, i = 0) => new URL(String(f.mock.calls[i].arguments[0]));
const init = (f: { mock: { calls: { arguments: unknown[] }[] } }, i = 0) => f.mock.calls[i].arguments[1] as RequestInit;

test("rutas, query y JWT", async (t) => {
  const f = t.mock.method(globalThis, "fetch", ok(balance));
  assert.deepEqual(await getBalance("j"), balance);
  assert.equal(url(f).pathname, "/api/portal/v1/sencillito/balance");
  assert.equal((init(f).headers as Record<string, string>)["x-token-dtex"], "j");

  f.mock.mockImplementation(ok({ items: [mov], next_cursor: null }));
  await getMovements("j", "c1");
  assert.equal(url(f, 1).pathname + url(f, 1).search, "/api/portal/v1/sencillito/movements?limit=50&cursor=c1");
  await getMovements("j");
  assert.equal(url(f, 2).search, "?limit=50");

  f.mock.mockImplementation(ok({ amount: 20000, methods: [{ method: "mercadopago", surcharge: 833, total_amount: 20833 }] }));
  assert.equal((await getPaymentMethods("j", 20000))[0].method, "mercadopago");
  assert.equal(url(f, 3).pathname + url(f, 3).search, "/api/portal/v1/payment_methods?purpose=sencillito_top_up&amount=20000");

  f.mock.mockImplementation(ok(intent({ status: "created", method: null, surcharge: null, total_amount: null }), 201));
  assert.deepEqual(await createTopUp("j", 20000, "k-1"), { uuid: "i-1" });
  assert.equal(url(f, 4).pathname, "/api/portal/v1/sencillito/top_ups");
  assert.equal(init(f, 4).method, "POST");
  assert.equal(init(f, 4).body, '{"amount":20000,"idempotency_key":"k-1"}');
  assert.equal((init(f, 4).headers as Record<string, string>)["x-token-dtex"], "j");

  f.mock.mockImplementation(ok({ uuid: "a/b", method: "debit", amount: 20000, surcharge: 357, total_amount: 20357, checkout_url: "https://kushkipagos.com/x" }));
  assert.equal((await checkout("j", "a/b", "debit")).checkout_url, "https://kushkipagos.com/x");
  assert.equal(url(f, 5).pathname, "/api/portal/v1/payment_intents/a%2Fb/checkout");
  assert.equal(init(f, 5).body, '{"method":"debit"}');

  f.mock.mockImplementation(ok(intent()));
  assert.equal((await getIntent("j", "i-1")).status, "approved");
  assert.equal(url(f, 6).pathname, "/api/portal/v1/payment_intents/i-1");
});

test("formas inválidas → NETWORK", async (t) => {
  const f = t.mock.method(globalThis, "fetch", ok({ ...balance, available: "1" }));
  const bad = (p: Promise<unknown>) => assert.rejects(p, (e) => e instanceof PortalApiError && e.code === "NETWORK");
  await bad(getBalance("j"));
  f.mock.mockImplementation(ok({ items: [{ ...mov, sign: 0 }], next_cursor: null }));
  await bad(getMovements("j"));
  f.mock.mockImplementation(ok({ items: "x", next_cursor: null }));
  await bad(getMovements("j"));
  f.mock.mockImplementation(ok({ amount: 20000, methods: [{ method: "bitcoin", surcharge: 1, total_amount: 2 }] }));
  await bad(getPaymentMethods("j", 20000));
  f.mock.mockImplementation(ok(intent({ status: "raro" as never })));
  await bad(getIntent("j", "i-1"));
  f.mock.mockImplementation(ok(intent({ environment: "qa" as never })));
  await bad(getIntent("j", "i-1"));
  f.mock.mockImplementation(ok({ uuid: "i-1", method: "debit", amount: 20000, surcharge: 357, total_amount: 20357 }));
  await bad(checkout("j", "i-1", "debit"));
});

test("isCheckoutUrl", () => {
  assert.equal(isCheckoutUrl("https://uat-webcheckout.kushkipagos.com/x", "debit"), true);
  assert.equal(isCheckoutUrl("https://kushkipagos.com/x", "apple_pay"), true);
  assert.equal(isCheckoutUrl("https://www.mercadopago.cl/checkout/v1/redirect?pref_id=1", "mercadopago"), true);
  assert.equal(isCheckoutUrl("https://mercadopago.com/x", "mercadopago"), true);
  assert.equal(isCheckoutUrl("http://kushkipagos.com/x", "debit"), false);
  assert.equal(isCheckoutUrl("https://kushkipagos.com.evil.io/x", "debit"), false);
  assert.equal(isCheckoutUrl("https://evilkushkipagos.com/x", "credit"), false);
  assert.equal(isCheckoutUrl("https://www.mercadopago.cl/x", "debit"), false);
  assert.equal(isCheckoutUrl("https://kushkipagos.com/x", "mercadopago"), false);
  assert.equal(isCheckoutUrl("no es url", "debit"), false);
});

test("parseAmount", () => {
  assert.deepEqual(parseAmount("20.000"), { amount: 20000 });
  assert.deepEqual(parseAmount("20000"), { amount: 20000 });
  assert.equal(parseAmount(undefined), null);
  assert.equal(parseAmount(""), null);
  assert.deepEqual(parseAmount("9999"), { error: "El monto mínimo es $10.000." });
  assert.deepEqual(parseAmount("5000001"), { error: "El monto máximo es $5.000.000." });
  for (const raw of ["abc", "100,5", "-20000", ["20000", "1"]]) assert.deepEqual(parseAmount(raw), { error: "Ingresa un monto en pesos, sin decimales." });
});

test("kushkiAllowed", () => {
  assert.equal(kushkiAllowed("m-1", " m-1 ,m-2"), true);
  assert.equal(kushkiAllowed("m-3", "m-1"), false);
  assert.equal(kushkiAllowed("m-1", undefined), false);
  assert.equal(kushkiAllowed("", ""), false);
});

test("movementLabel", () => {
  assert.equal(movementLabel("deposito_comercio"), "Carga de saldo");
  assert.equal(movementLabel("recarga"), "Recarga");
  assert.equal(movementLabel("pago_cuenta"), "Pago de cuenta");
  assert.equal(movementLabel("credito_bienvenida"), "Crédito de bienvenida");
  assert.equal(movementLabel("credito_bienvenida_descuento"), "Descuento del crédito de bienvenida");
  assert.equal(movementLabel("asignacion_credito"), "Asignación de crédito");
  assert.equal(movementLabel("foo_bar"), "Foo bar");
});

test("intentView", () => {
  assert.deepEqual(intentView(intent()), { tone: "ok", title: "Carga aprobada", note: "Se acreditaron $20.000 a tu saldo." });
  assert.deepEqual(intentView(intent({ environment: "uat", credited: false })), { tone: "test", title: "Pago de prueba", note: "Pago de prueba: no se acreditó saldo." });
  assert.equal(intentView(intent({ status: "declined" })).tone, "error");
  assert.equal(intentView(intent({ status: "declined" })).title, "Pago rechazado");
  assert.equal(intentView(intent({ status: "expired" })).title, "El pago venció");
  for (const status of ["created", "pending"] as const) {
    const v = intentView(intent({ status }));
    assert.equal(v.tone, "wait");
    assert.equal(v.title, "Estamos confirmando tu pago");
  }
});

test("topUpError", () => {
  assert.equal(topUpError(new PortalApiError("INTENT_NOT_PAYABLE", 409)), "Este pago ya no se puede usar. Vuelve a elegir el medio de pago.");
  assert.equal(topUpError(new PortalApiError("VALIDATION_ERROR", 400, { field: "amount", min: 10000, max: 5000000 })), "El monto debe estar entre $10.000 y $5.000.000.");
  assert.equal(topUpError(new Error("x")), "No pudimos iniciar el pago. Intenta de nuevo en unos minutos.");
});

test("startTopUp: crea con la clave recibida, pide checkout y valida el host", async (t) => {
  const co = { uuid: "i-1", method: "debit", amount: 20000, surcharge: 357, total_amount: 20357, checkout_url: "https://uat-webcheckout.kushkipagos.com/x" };
  const f = t.mock.method(globalThis, "fetch", async (u: unknown) =>
    String(u).endsWith("/top_ups") ? ok(intent({ status: "created" }), 201)() : ok(co)(),
  );
  assert.deepEqual(await startTopUp("j", 20000, "debit", "k-7"), { url: co.checkout_url });
  assert.equal(f.mock.callCount(), 2);
  assert.match(String(init(f, 0).body), /"idempotency_key":"k-7"/);
  assert.equal(url(f, 1).pathname, "/api/portal/v1/payment_intents/i-1/checkout");

  co.checkout_url = "https://evil.io/x";
  assert.deepEqual(await startTopUp("j", 20000, "debit", "k-7"), { error: "No pudimos iniciar el pago. Intenta de nuevo en unos minutos." });

  f.mock.mockImplementation(async (u: unknown) => (String(u).endsWith("/top_ups") ? ok(intent({ status: "created" }), 201)() : fail(409, "INTENT_NOT_PAYABLE")()));
  assert.deepEqual(await startTopUp("j", 20000, "debit", "k-7"), { error: "Este pago ya no se puede usar. Vuelve a elegir el medio de pago." });
});

test("revisión: aprobado sin acreditar no dice que se acreditó", () => {
  const v = intentView(intent({ credited: false, credited_at: null }));
  assert.equal(v.tone, "wait");
  assert.equal(v.title, "Pago aprobado");
  assert.equal(v.note, "Estamos acreditando tu saldo. Vuelve a consultar en un momento.");
});

test("revisión: parseAmount no confunde puntos decimales con miles", () => {
  for (const raw of ["50000.00", "1.0000", "20.00", ".20000", "20..000"]) assert.deepEqual(parseAmount(raw), { error: "Ingresa un monto en pesos, sin decimales." });
  assert.deepEqual(parseAmount("1.500.000"), { amount: 1500000 });
});

test("revisión: intent de otro propósito y fechas inválidas → NETWORK", async (t) => {
  const f = t.mock.method(globalThis, "fetch", ok(intent({ purpose: "monthly_fee" })));
  await assert.rejects(getIntent("j", "i-1"), (e) => e instanceof PortalApiError && e.code === "NETWORK");
  f.mock.mockImplementation(ok({ items: [{ ...mov, created_at: "ayer" }], next_cursor: null }));
  await assert.rejects(getMovements("j"), (e) => e instanceof PortalApiError && e.code === "NETWORK");
});
