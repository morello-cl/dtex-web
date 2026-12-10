// Equipos del comercio (contrato: docs/portal/contratos.md §9). Etapa 1: solo
// lectura. Cálculo de presentación como función pura. Sin imports de next/*.
import { PortalApiError, portalRequest } from "./auth.ts";

type Settings = {
  extended_session: boolean | null;
  session_max_hours: number | null;
  cash_count: boolean | null;
  blind_cash_count: boolean | null;
  cash_float_required: boolean | null;
};
export type Equipment = {
  uuid: string;
  tid: string;
  serial: string | null;
  brand: string | null;
  model: string | null;
  name: string | null;
  status: "active" | "inactive";
  activated_at: string | null;
  app_version: string | null;
  branch: { uuid: string | null; name: string | null };
  // null se tolera: equivale a que el equipo no informó nada.
  settings: Settings | null;
};

const str = (v: unknown) => typeof v === "string";
const optStr = (v: unknown) => v === null || str(v);
const optDate = (v: unknown) => v === null || (str(v) && !Number.isNaN(Date.parse(v)));
const optBool = (v: unknown) => v === null || v === undefined || typeof v === "boolean";
const optHours = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isInteger(v) && v >= 0);

export async function getEquipment(jwt: string): Promise<Equipment[]> {
  const d = await portalRequest<{ items: Equipment[] }>("/api/portal/v1/equipment", { headers: { "x-token-dtex": jwt }, signal: AbortSignal.timeout(8000) });
  const ok =
    Array.isArray(d?.items) &&
    d.items.every(
      (e) =>
        str(e?.uuid) &&
        str(e.tid) &&
        [e.serial, e.brand, e.model, e.name, e.app_version].every(optStr) &&
        optDate(e.activated_at) &&
        (e.status === "active" || e.status === "inactive") &&
        optStr(e.branch?.name) &&
        (e.settings === null ||
          (typeof e.settings === "object" &&
            [e.settings.extended_session, e.settings.cash_count, e.settings.blind_cash_count, e.settings.cash_float_required].every(optBool) &&
            optHours(e.settings.session_max_hours))),
    );
  if (!ok) throw new PortalApiError("NETWORK", 502);
  return d.items;
}

const day = new Intl.DateTimeFormat("es-CL", { dateStyle: "long", timeZone: "America/Santiago" });
const yesNo = (v: boolean | null | undefined) => (v == null ? "Sin dato" : v ? "Sí" : "No");
const hours = (h: number | null | undefined) => (h == null ? "Sin dato" : h === 0 ? "Sin límite" : `${h} ${h === 1 ? "hora" : "horas"}`);

export type EquipmentView = ReturnType<typeof buildEquipment>[number];

export function buildEquipment(items: Equipment[]) {
  return items.map((e) => {
    const s = e.settings;
    const model = [e.brand, e.model].filter(Boolean).join(" ");
    const facts = [
      e.branch.name && { label: "Sucursal", value: e.branch.name },
      e.serial && { label: "N° de serie", value: e.serial },
      e.app_version && { label: "Versión de la app", value: e.app_version },
      e.activated_at && { label: "Activado", value: day.format(new Date(e.activated_at)) },
    ].filter((r): r is { label: string; value: string } => Boolean(r));
    return {
      key: e.uuid,
      title: e.name ?? e.tid,
      subtitle: `TID ${e.tid}${model ? ` · ${model}` : ""}`,
      active: e.status === "active",
      status: e.status === "active" ? "Activo" : "Inactivo",
      facts,
      // Nombres como los usa la app: la jornada comercial y el arqueo de caja.
      settings: [
        { label: "Jornada que cruza la medianoche", value: yesNo(s?.extended_session) },
        { label: "Duración máxima de la jornada", value: hours(s?.session_max_hours) },
        { label: "Control de caja y arqueo", value: yesNo(s?.cash_count) },
        { label: "Arqueo ciego", value: yesNo(s?.blind_cash_count) },
        { label: "Fondo inicial obligatorio", value: yesNo(s?.cash_float_required) },
      ],
    };
  });
}
