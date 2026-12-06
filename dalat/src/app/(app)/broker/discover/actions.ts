"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { LinkError, cancelRequest, requestFacility } from "@/lib/links";

export async function requestCollabAction(facilityId: string, note: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!z.uuid().safeParse(facilityId).success) return { error: "Không hợp lệ" };
  try { await requestFacility(user.id, facilityId, note); } catch (e) { if (e instanceof LinkError) return { error: e.message }; throw e; }
  revalidatePath("/broker/discover");
  return {};
}

export async function cancelCollabAction(hostId: string, facilityId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!z.uuid().safeParse(hostId).success || !z.uuid().safeParse(facilityId).success) return { error: "Không hợp lệ" };
  try { await cancelRequest(user.id, hostId, facilityId); } catch (e) { if (e instanceof LinkError) return { error: e.message }; throw e; }
  revalidatePath("/broker/discover");
  return {};
}
