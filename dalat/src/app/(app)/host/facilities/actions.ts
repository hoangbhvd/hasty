"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { deleteFacility, FacilityError, moveProperty, saveFacility } from "@/lib/facilities";
import { optText, optUrl } from "@/lib/validators";
import type { FormState } from "@/app/(auth)/actions";

async function run(f: (hostId: string) => Promise<unknown>): Promise<FormState> {
  const user = await requireUser();
  if (!user.isHost) return { error: "Tài khoản chưa bật chế độ Chủ nhà" };
  try {
    await f(user.id);
  } catch (e) {
    if (e instanceof FacilityError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath("/host/properties");
  return {};
}

const schema = z.object({ name: z.string().trim().min(2, "Nhập tên cơ sở").max(120), address: optText, googleMapsUrl: optUrl });

/** id rỗng = tạo mới */
export async function saveFacilityAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = schema.safeParse(Object.fromEntries(fd.entries()));
  if (!p.success) return { error: p.error.issues[0].message };
  return run((h) => saveFacility(h, id || null, { name: p.data.name, address: p.data.address ?? null, googleMapsUrl: p.data.googleMapsUrl ?? null }));
}

export async function movePropertyAction(propertyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const to = z.uuid().safeParse(fd.get("facilityId"));
  if (!to.success) return { error: "Chọn cơ sở" };
  const r = await run((h) => moveProperty(h, propertyId, to.data));
  revalidatePath(`/host/properties/${propertyId}`);
  return r;
}

export async function deleteFacilityAction(id: string): Promise<{ error?: string }> {
  return (await run((h) => deleteFacility(h, id))) ?? {};
}
