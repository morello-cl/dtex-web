import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import EquipmentList from "@/components/portal/Equipment";
import { PortalApiError } from "@/lib/portal/auth";
import { buildEquipment, getEquipment, type Equipment } from "@/lib/portal/equipment";
import { requireMe, SESSION_COOKIE } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Equipos" };

export default async function EquiposPage() {
  await requireMe();
  const jwt = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  let items: Equipment[] | null = null;
  let status = 0;
  try {
    items = await getEquipment(jwt);
  } catch (e) {
    status = e instanceof PortalApiError ? e.status : 0;
  }
  if (status === 401) redirect("/portal/ingresar");
  if (!items) redirect("/portal/mantencion");
  return <EquipmentList items={buildEquipment(items)} />;
}
