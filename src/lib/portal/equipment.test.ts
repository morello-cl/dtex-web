import assert from "node:assert/strict";
import test from "node:test";
import { buildEquipment, getEquipment, type Equipment } from "./equipment.ts";

const settings = { extended_session: true, session_max_hours: 0, cash_count: true, blind_cash_count: false, cash_float_required: null };
const eq = (over: Partial<Equipment> = {}): Equipment => ({
  uuid: "e1", tid: "TID7", serial: "SN1", brand: "Sunmi", model: "P3", name: "Caja 1",
  status: "active", activated_at: "2026-03-05T13:00:00Z", app_version: "6.26.0",
  branch: { uuid: "b1", name: "Local Centro" },
  settings,
  ...over,
});
const ok = (data: unknown) => async () => new Response(JSON.stringify({ error: false, message: null, data }), { status: 200 });

test("equipo: nombre, modelo, sucursal, estado y configuración legible", () => {
  const [v] = buildEquipment([eq()]);
  assert.equal(v.title, "Caja 1");
  assert.equal(v.subtitle, "TID TID7 · Sunmi P3");
  assert.equal(v.active, true);
  assert.equal(v.status, "Activo");
  const f = Object.fromEntries(v.facts.map((r) => [r.label, r.value]));
  assert.equal(f["Sucursal"], "Local Centro");
  assert.equal(f["N° de serie"], "SN1");
  assert.equal(f["Versión de la app"], "6.26.0");
  assert.equal(f["Activado"], "5 de marzo de 2026");
  const s = Object.fromEntries(v.settings.map((r) => [r.label, r.value]));
  assert.equal(s["Jornada que cruza la medianoche"], "Sí");
  assert.equal(s["Duración máxima de la jornada"], "Sin límite");
  assert.equal(s["Control de caja y arqueo"], "Sí");
  assert.equal(s["Arqueo ciego"], "No");
  assert.equal(s["Fondo inicial obligatorio"], "Sin dato");
});

test("equipo sin nombre ni modelo, inactivo, con 8 horas", () => {
  const [v] = buildEquipment([eq({ name: null, brand: null, model: null, serial: null, activated_at: null, app_version: null, status: "inactive", branch: { uuid: null, name: null }, settings: { ...settings, session_max_hours: 8 } })]);
  assert.equal(v.title, "TID7");
  assert.equal(v.subtitle, "TID TID7");
  assert.equal(v.status, "Inactivo");
  assert.deepEqual(v.facts.map((r) => r.label), []);
  assert.equal(v.settings.find((r) => r.label === "Duración máxima de la jornada")?.value, "8 horas");
  assert.equal(buildEquipment([eq({ settings: { ...settings, session_max_hours: 1 } })])[0].settings[1].value, "1 hora");
});

test("getEquipment: válido; forma inválida → 502; settings vacío se tolera", async (t) => {
  const f = t.mock.method(globalThis, "fetch", ok({ items: [eq()] }));
  assert.equal((await getEquipment("jwt"))[0].tid, "TID7");
  assert.ok(String(f.mock.calls[0].arguments[0]).endsWith("/api/portal/v1/equipment"));
  f.mock.mockImplementation(ok({ items: [{ ...eq(), status: "baja" }] }));
  await assert.rejects(getEquipment("jwt"), { status: 502 });
  f.mock.mockImplementation(ok({ items: [{ ...eq(), settings: { ...settings, cash_count: 1 } }] }));
  await assert.rejects(getEquipment("jwt"), { status: 502 });
  f.mock.mockImplementation(ok({ items: [{ ...eq(), settings: null }] }));
  assert.equal(buildEquipment(await getEquipment("jwt"))[0].settings.every((r) => r.value === "Sin dato"), true);
});

test("revisión: activated_at inválida → 502", async (t) => {
  t.mock.method(globalThis, "fetch", ok({ items: [eq({ activated_at: "nunca" })] }));
  await assert.rejects(getEquipment("jwt"), { status: 502 });
});
