import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRequest, intentView, isTuuCheckoutUrl, monthLabel } from "./pay.ts";

test("isTuuCheckoutUrl: solo https y hosts de TUU", () => {
  assert.equal(isTuuCheckoutUrl("https://payment.haulmer.dev/secure/payment-intent/65f1a2b3c4d5e6f7a8b9c0d1"), true);
  assert.equal(isTuuCheckoutUrl("https://payment.haulmer.com/secure/payment-intent/abc"), true);
  assert.equal(isTuuCheckoutUrl("https://other.haulmer.dev/x"), false);
  assert.equal(isTuuCheckoutUrl("https://x.payment.haulmer.dev/x"), false);
  for (const bad of ["http://core.payment.haulmer.com/x", "https://haulmer.com.evil.cl/x", "https://evilhaulmer.com/x", "javascript:alert(1)", "no-url"])
    assert.equal(isTuuCheckoutUrl(bad), false, bad);
});

test("checkRequest rechaza formas rotas", () => {
  const ok = { status: "pending", merchant_name: "MUFIN SPA", months: ["2026-11"], months_text: "Noviembre 2026", installments: [], total: 9990, expires_at: "2026-12-21T00:00:00-03:00", paid_at: null, receipt: null, environment: "test" };
  assert.equal(checkRequest(ok).total, 9990);
  for (const bad of [{ status: "otro" }, { total: "9990" }, { environment: "uat" }, { months: [1] }, { receipt: { transaction_id: 1 } }, { receipt: "x" }])
    assert.throws(() => checkRequest({ ...ok, ...bad }), JSON.stringify(bad));
});

test("intentView: prueba, aprobado, fallido y en espera", () => {
  assert.equal(intentView({ status: "completed", environment: "test", registered: true }).tone, "test");
  assert.equal(intentView({ status: "completed", environment: "prod", registered: true }).tone, "ok");
  assert.equal(intentView({ status: "needs_review", environment: "prod", registered: true }).title, "Recibimos tu pago");
  assert.equal(intentView({ status: "failed", environment: "prod", registered: false }).tone, "error");
  assert.equal(intentView({ status: "pending", environment: "prod", registered: false }).tone, "wait");
  assert.equal(monthLabel("2026-10"), "Octubre 2026");
});
