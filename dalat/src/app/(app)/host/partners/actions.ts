"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { TierEnum } from "@/lib/validators";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { LinkError, respondFacility, respondRequest, setLinkFacilities } from "@/lib/links";

async function ownedLink(linkId: string) {
  const user = await requireUser();
  const link = await prisma.hostBrokerLink.findFirst({ where: { id: linkId, hostId: user.id } });
  return link;
}

export async function setLinkStatusAction(linkId: string, status: "APPROVED" | "BLOCKED" | "PENDING"): Promise<{ error?: string }> {
  if (!["APPROVED", "BLOCKED", "PENDING"].includes(status)) return { error: "Trạng thái không hợp lệ" };
  if (!(await ownedLink(linkId))) return { error: "Không tìm thấy" };
  await prisma.hostBrokerLink.update({ where: { id: linkId }, data: { status } });
  revalidatePath("/host/partners");
  return {};
}

export async function setLinkTierAction(linkId: string, tier: string): Promise<{ error?: string }> {
  const t = TierEnum.safeParse(tier);
  if (!t.success) return { error: "Hạng không hợp lệ" };
  if (!(await ownedLink(linkId))) return { error: "Không tìm thấy" };
  await prisma.hostBrokerLink.update({ where: { id: linkId }, data: { tier: t.data } });
  revalidatePath("/host/partners");
  return {};
}

const Ids = z.array(z.uuid()).max(200);

async function asHost(run: (hostId: string) => Promise<unknown>): Promise<{ error?: string }> {
  const user = await requireUser();
  try { await run(user.id); } catch (e) { if (e instanceof LinkError) return { error: e.message }; throw e; }
  revalidatePath("/host/partners");
  revalidatePath("/host/overview");
  return {};
}

/** Chấp nhận yêu cầu từ link mời cho các cơ sở được chọn. */
export async function approveRequestAction(linkId: string, tier: string, facilityIds: string[]): Promise<{ error?: string }> {
  const t = TierEnum.safeParse(tier), ids = Ids.safeParse(facilityIds);
  if (!t.success) return { error: "Hạng không hợp lệ" };
  if (!ids.success) return { error: "Cơ sở không hợp lệ" };
  return asHost((h) => respondRequest(h, linkId, { decision: "APPROVE", tier: t.data, facilityIds: ids.data }));
}

export async function rejectRequestAction(linkId: string): Promise<{ error?: string }> {
  return asHost((h) => respondRequest(h, linkId, { decision: "REJECT" }));
}

export async function respondFacilityAction(accessId: string, approve: boolean, tier: string): Promise<{ error?: string }> {
  const t = TierEnum.safeParse(tier);
  if (!z.uuid().safeParse(accessId).success || !t.success) return { error: "Không hợp lệ" };
  return asHost((h) => respondFacility(h, accessId, approve === true ? { decision: "APPROVE", tier: t.data } : { decision: "REJECT" }));
}

/** ids = null: mọi cơ sở, kể cả cơ sở thêm sau. */
export async function setLinkFacilitiesAction(linkId: string, facilityIds: string[] | null): Promise<{ error?: string }> {
  const ids = Ids.nullable().safeParse(facilityIds);
  if (!z.uuid().safeParse(linkId).success || !ids.success) return { error: "Không hợp lệ" };
  return asHost((h) => setLinkFacilities(h, linkId, ids.data));
}

const AccessRoleEnum = z.enum(["BROKER", "CO_HOST", "CARETAKER"]);

/** Vai trò + đặt ngay + phạm vi căn của 1 đối tác. Co-host luôn được đặt ngay; ids rỗng/null = mọi căn. */
export async function setLinkAccessAction(linkId: string, input: { accessRole: string; allowInstantBook: boolean; assignedPropertyIds: string[] | null; coHostSeesNet?: boolean }): Promise<{ error?: string }> {
  const user = await requireUser();
  const role = AccessRoleEnum.safeParse(input.accessRole);
  if (!role.success) return { error: "Vai trò không hợp lệ" };
  const link = await prisma.hostBrokerLink.findFirst({ where: { id: linkId, hostId: user.id } });
  if (!link) return { error: "Không tìm thấy" };
  let ids: string[] | null = null;
  if (input.assignedPropertyIds && input.assignedPropertyIds.length > 0) {
    const own = await prisma.property.findMany({ where: { hostId: user.id, sourceType: "HOST_MANAGED", id: { in: input.assignedPropertyIds } }, select: { id: true } });
    if (own.length !== new Set(input.assignedPropertyIds).size) return { error: "Có căn không thuộc về bạn" };
    ids = own.map((p) => p.id);
  }
  await prisma.hostBrokerLink.update({
    where: { id: link.id },
    data: { accessRole: role.data, coHostSeesNet: role.data === "CO_HOST" && !!input.coHostSeesNet, allowInstantBook: role.data === "CO_HOST" ? true : role.data === "CARETAKER" ? false : input.allowInstantBook, assignedPropertyIds: role.data === "BROKER" ? Prisma.DbNull : ids === null ? Prisma.DbNull : ids },
  });
  revalidatePath("/host/partners");
  return {};
}
