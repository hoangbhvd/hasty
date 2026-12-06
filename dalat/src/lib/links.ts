// Luồng xin cộng tác 2 chiều (spec 9.3). Chủ nhà duyệt riêng từng cơ sở.
import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";

export class LinkError extends Error {}
type Tier = "STANDARD" | "VIP" | "AGENCY";

async function parties(brokerId: string, hostId: string) {
  if (brokerId === hostId) throw new LinkError("Không thể tự liên kết với chính mình");
  const [broker, host] = await Promise.all([
    prisma.user.findUnique({ where: { id: brokerId }, select: { isBroker: true, fullName: true } }),
    prisma.user.findFirst({ where: { id: hostId, isHost: true }, select: { id: true } }),
  ]);
  if (!broker?.isBroker) throw new LinkError("Tài khoản chưa bật chế độ CTV");
  if (!host) throw new LinkError("Không tìm thấy chủ nhà");
  return broker;
}

const clean = (note?: string) => note?.trim().slice(0, 500) || null;
const linkOf = (hostId: string, brokerId: string) => prisma.hostBrokerLink.findUnique({ where: { hostId_brokerId: { hostId, brokerId } } });

/** Xin cộng tác với chủ nhà (đi từ link mời): chủ nhà chọn cơ sở lúc duyệt. */
export async function requestCollab(brokerId: string, hostId: string, note?: string) {
  const broker = await parties(brokerId, hostId);
  const text = clean(note);
  const existing = await linkOf(hostId, brokerId);
  if (existing) {
    // Đã duyệt / đang chờ / bị chặn thì giữ nguyên; chỉ cho xin lại sau khi bị từ chối
    if (existing.status !== "REJECTED") return existing;
    const l = await prisma.hostBrokerLink.update({ where: { id: existing.id }, data: { status: "PENDING", requestNote: text, respondedAt: null, allFacilities: true } });
    await notifyUsers([hostId], `CTV ${broker.fullName} xin cộng tác lại`, "/host/partners");
    return l;
  }
  const l = await prisma.hostBrokerLink.create({ data: { hostId, brokerId, requestNote: text } });
  await notifyUsers([hostId], `CTV ${broker.fullName} xin cộng tác`, "/host/partners");
  return l;
}

/** Xin cộng tác ở MỘT cơ sở đang hiển thị cho CTV. */
export async function requestFacility(brokerId: string, facilityId: string, note?: string) {
  const f = await prisma.facility.findFirst({
    where: { id: facilityId, hostId: { not: null }, properties: { some: { sourceType: "HOST_MANAGED", isPublicDirectory: true } } },
    select: { id: true, hostId: true, name: true },
  });
  if (!f?.hostId) throw new LinkError("Không tìm thấy cơ sở");
  const hostId = f.hostId;
  const broker = await parties(brokerId, hostId);
  const text = clean(note);
  let link = await linkOf(hostId, brokerId);
  // Bị chặn, đã được mọi cơ sở, hoặc đang chờ duyệt cả chủ nhà: không có gì để xin thêm
  if (link && (link.status === "BLOCKED" || (link.allFacilities && link.status !== "REJECTED"))) return;
  if (!link) link = await prisma.hostBrokerLink.create({ data: { hostId, brokerId, allFacilities: false } });
  else if (link.status === "REJECTED") link = await prisma.hostBrokerLink.update({ where: { id: link.id }, data: { status: "PENDING", allFacilities: false, respondedAt: null } });
  const key = { linkId_facilityId: { linkId: link.id, facilityId } };
  const cur = await prisma.facilityAccess.findUnique({ where: key });
  if (cur && cur.status !== "REJECTED") return;
  await prisma.facilityAccess.upsert({
    where: key,
    create: { linkId: link.id, facilityId, requestNote: text },
    update: { status: "PENDING", requestNote: text, respondedAt: null },
  });
  await notifyUsers([hostId], `CTV ${broker.fullName} xin cộng tác ở ${f.name}`, "/host/partners");
}

/** CTV huỷ yêu cầu đang chờ duyệt (một cơ sở, hoặc cả yêu cầu với chủ nhà). */
export async function cancelRequest(brokerId: string, hostId: string, facilityId?: string) {
  const link = await linkOf(hostId, brokerId);
  if (link && facilityId) {
    const r = await prisma.facilityAccess.deleteMany({ where: { linkId: link.id, facilityId, status: "PENDING" } });
    if (r.count > 0) {
      if (link.status === "PENDING" && (await prisma.facilityAccess.count({ where: { linkId: link.id, status: { not: "REJECTED" } } })) === 0) {
        await prisma.hostBrokerLink.delete({ where: { id: link.id } });
      }
      return;
    }
  }
  const r = await prisma.hostBrokerLink.deleteMany({ where: { hostId, brokerId, status: "PENDING" } });
  if (r.count === 0) throw new LinkError("Không có yêu cầu nào đang chờ");
}

/** Cơ sở của chủ nhà trong danh sách id; ném lỗi nếu có id lạ. */
async function ownFacilities(hostId: string, ids: string[]) {
  const uniq = [...new Set(ids)];
  if ((await prisma.facility.count({ where: { hostId, id: { in: uniq } } })) !== uniq.length) throw new LinkError("Có cơ sở không thuộc về bạn");
  return uniq;
}

/** Đặt phạm vi cơ sở của một liên kết: null = mọi cơ sở. Yêu cầu đang chờ ở cơ sở không được chọn vẫn giữ để duyệt sau. */
async function applyScope(linkId: string, ids: string[] | null) {
  const now = new Date();
  await prisma.$transaction([
    prisma.hostBrokerLink.update({ where: { id: linkId }, data: { allFacilities: ids === null } }),
    ...(ids === null
      ? [prisma.facilityAccess.deleteMany({ where: { linkId } })]
      : [
          prisma.facilityAccess.deleteMany({ where: { linkId, status: "APPROVED", facilityId: { notIn: ids } } }),
          ...ids.map((facilityId) => prisma.facilityAccess.upsert({
            where: { linkId_facilityId: { linkId, facilityId } },
            create: { linkId, facilityId, status: "APPROVED", respondedAt: now },
            update: { status: "APPROVED", respondedAt: now },
          })),
        ]),
  ]);
}

/** Chủ nhà đổi các cơ sở mà một đối tác được cộng tác. */
export async function setLinkFacilities(hostId: string, linkId: string, ids: string[] | null) {
  if (!(await prisma.hostBrokerLink.findFirst({ where: { id: linkId, hostId }, select: { id: true } }))) throw new LinkError("Không tìm thấy đối tác");
  await applyScope(linkId, ids === null ? null : await ownFacilities(hostId, ids));
}

type Decision = { decision: "APPROVE"; tier: Tier } | { decision: "REJECT" };

/** Duyệt / từ chối yêu cầu cộng tác cả chủ nhà (từ link mời). Chấp nhận kèm `facilityIds` = chỉ các cơ sở đó. */
export async function respondRequest(hostId: string, linkId: string, d: Decision & { facilityIds?: string[] }) {
  const link = await prisma.hostBrokerLink.findFirst({ where: { id: linkId, hostId }, include: { host: { select: { fullName: true } } } });
  if (!link) throw new LinkError("Không tìm thấy yêu cầu");
  if (link.status !== "PENDING") throw new LinkError("Yêu cầu này đã được xử lý");
  const approve = d.decision === "APPROVE";
  if (approve && d.facilityIds) {
    if (d.facilityIds.length === 0) throw new LinkError("Chọn ít nhất một cơ sở");
    await applyScope(linkId, await ownFacilities(hostId, d.facilityIds));
  }
  await prisma.hostBrokerLink.update({
    where: { id: linkId },
    data: { status: approve ? "APPROVED" : "REJECTED", respondedAt: new Date(), ...(d.decision === "APPROVE" ? { tier: d.tier } : {}) },
  });
  await notifyUsers([link.brokerId], approve ? `${link.host.fullName} đã duyệt bạn cộng tác` : `${link.host.fullName} từ chối yêu cầu cộng tác`, approve ? "/broker/properties" : "/broker/discover");
}

/** Duyệt / từ chối yêu cầu cộng tác ở một cơ sở. Hạng giá chỉ đặt khi đây là lần đầu hai bên liên kết. */
export async function respondFacility(hostId: string, accessId: string, d: Decision) {
  const a = await prisma.facilityAccess.findFirst({
    where: { id: accessId, link: { hostId } },
    include: { facility: { select: { name: true } }, link: { include: { host: { select: { fullName: true } } } } },
  });
  if (!a) throw new LinkError("Không tìm thấy yêu cầu");
  if (a.status !== "PENDING" || a.link.status === "BLOCKED") throw new LinkError("Yêu cầu này đã được xử lý");
  const approve = d.decision === "APPROVE";
  const now = new Date();
  await prisma.facilityAccess.update({ where: { id: accessId }, data: { status: approve ? "APPROVED" : "REJECTED", respondedAt: now } });
  if (d.decision === "APPROVE" && a.link.status !== "APPROVED") {
    await prisma.hostBrokerLink.update({ where: { id: a.linkId }, data: { status: "APPROVED", tier: d.tier, respondedAt: now } });
  } else if (!approve && a.link.status === "PENDING" && (await prisma.facilityAccess.count({ where: { linkId: a.linkId, status: { not: "REJECTED" } } })) === 0) {
    await prisma.hostBrokerLink.update({ where: { id: a.linkId }, data: { status: "REJECTED", respondedAt: now } });
  }
  const who = a.link.host.fullName;
  await notifyUsers([a.link.brokerId], approve ? `${who} đã duyệt bạn cộng tác ở ${a.facility.name}` : `${who} từ chối yêu cầu cộng tác ở ${a.facility.name}`, approve ? "/broker/properties" : "/broker/discover");
}

/** Yêu cầu theo cơ sở đang chờ, và yêu cầu cả chủ nhà (không kèm cơ sở nào). */
export const pendingFacilityWhere = (hostId: string) => ({ status: "PENDING" as const, link: { hostId, status: { not: "BLOCKED" as const } } });
export const pendingLinkWhere = (hostId: string) => ({ hostId, status: "PENDING" as const, facilities: { none: { status: "PENDING" as const } } });

export async function countPending(hostId: string) {
  const [a, b] = await Promise.all([
    prisma.facilityAccess.count({ where: pendingFacilityWhere(hostId) }),
    prisma.hostBrokerLink.count({ where: pendingLinkWhere(hostId) }),
  ]);
  return a + b;
}
