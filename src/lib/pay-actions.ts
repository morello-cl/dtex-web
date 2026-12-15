"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { startPayment } from "./pay";

export type PayState = { error: string | null };

// uuid va enlazado con bind; key la genera la página. redirect() lanza: va fuera de cualquier try/catch.
export async function payAction(uuid: string, _prev: PayState, fd: FormData): Promise<PayState> {
  const r = await startPayment(uuid, String(fd.get("key") ?? ""), (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim());
  if ("error" in r) return { error: r.error };
  redirect(r.url);
}
