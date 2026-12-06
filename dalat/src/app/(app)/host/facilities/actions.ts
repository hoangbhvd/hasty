"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { deleteFacility, FacilityError, moveProperty, saveFacility, setFacilityPublic, type Owner } from "@/lib/facilities";
import { AreaEnum, optPhone, optText, optUrl } from "@/lib/validators";
import { normalizePhone } from "@/lib/phone";
import type { FormState } from "@/app/(auth)/actions";

type As = "host" | "broker";

async function run(as: As, f: (owner: Owner) => Promise<unknown>): Promise<FormState> {
  const user = await requireUser();
  if (as === "host" ? !user.isHost : !user.isBroker) return { error: "Tài khoản chưa bật chế độ này" };
  try {
    await f(as === "host" ? user.id : { brokerId: user.id });
  } catch (e) {
    if (e instanceof FacilityError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath(`/${as}/properties`);
  return {};
}

const schema = z.object({
  name: z.string().trim().min(2, "Nhập tên cơ sở").max(120), address: optText, googleMapsUrl: optUrl,
  area: AreaEnum.catch("KHAC"), ownerName: optText, ownerPhone: optPhone, caretakerPhone: optPhone,
});
const ph = (s?: string) => (s ? (normalizePhone(s) ?? s) : null);

/** id rỗng = tạo mới */
export async function saveFacilityAction(as: As, id: string, _: FormState, fd: FormData): Promise<FormState> {
  const p = schema.safeParse(Object.fromEntries(fd.entries()));
  if (!p.success) return { error: p.error.issues[0].message };
  const v = p.data;
  return run(as, (o) => saveFacility(o, id || null, {
    name: v.name, address: v.address ?? null, googleMapsUrl: v.googleMapsUrl ?? null, area: v.area,
    ownerName: v.ownerName ?? null, ownerPhone: ph(v.ownerPhone), caretakerPhone: ph(v.caretakerPhone),
  }));
}

export async function movePropertyAction(as: As, propertyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const to = z.uuid().safeParse(fd.get("facilityId"));
  if (!to.success) return { error: "Chọn cơ sở" };
  const r = await run(as, (o) => moveProperty(o, propertyId, to.data));
  revalidatePath(`/${as}/properties/${propertyId}`);
  return r;
}

export async function deleteFacilityAction(as: As, id: string): Promise<{ error?: string }> {
  return (await run(as, (o) => deleteFacility(o, id))) ?? {};
}

export async function setFacilityPublicAction(id: string, on: boolean): Promise<{ error?: string }> {
  if (!z.uuid().safeParse(id).success) return { error: "Không hợp lệ" };
  return (await run("host", (o) => setFacilityPublic(o as string, id, on === true))) ?? {};
}
