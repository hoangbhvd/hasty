import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { PartnerRow } from "@/components/partner-row";
import { CopyButton } from "@/components/copy-button";
import { assignedIds } from "@/lib/staff";
import { PendingList, pendingRequests } from "@/components/pending-list";

export default async function PartnersPage() {
  const user = await requireUser();
  const links = await prisma.hostBrokerLink.findMany({
    where: { hostId: user.id },
    include: { broker: { select: { fullName: true, phone: true, avatarUrl: true, brokerBio: true } }, facilities: { where: { status: "APPROVED" }, select: { facilityId: true } } },
    orderBy: [{ status: "asc" }, { id: "asc" }],
  });
  const props = await prisma.property.findMany({ where: { hostId: user.id, sourceType: "HOST_MANAGED" }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const pending = await pendingRequests(user.id);
  const facilities = await prisma.facility.findMany({ where: { hostId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const rest = links.filter((l) => l.status !== "PENDING");
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const inviteUrl = `${base}/invite/${user.id}`;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Đối tác CTV</h1>
      <section className="space-y-2 rounded border border-black bg-white shadow-brutal-sm md:brutal-card p-4">
        <h2 className="font-medium">Link mời CTV</h2>
        <p className="text-sm text-muted-foreground">Gửi link này cho CTV. Họ gửi yêu cầu, bạn chọn cơ sở, phân hạng và duyệt bên dưới.</p>
        <div className="flex items-center gap-2">
          <input readOnly value={inviteUrl} aria-label="Link mời" className="brutal-input h-10 min-w-0 flex-1 bg-muted px-2 text-sm" />
          <CopyButton text={inviteUrl} />
        </div>
      </section>
      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Chờ duyệt ({pending.length})</h2>
          <PendingList requests={pending} />
        </section>
      )}
      {rest.length === 0 && pending.length === 0 ? (
        <p className="text-muted-foreground">Chưa có CTV nào liên kết.</p>
      ) : rest.length === 0 ? null : (
        <ul className="divide-y divide-black rounded border border-black bg-white">
          {rest.map((l) => (
            <PartnerRow key={l.id} properties={props} facilities={facilities} link={{ facilityIds: l.allFacilities ? null : l.facilities.map((a) => a.facilityId), id: l.id, brokerId: l.brokerId, name: l.broker.fullName, phone: l.broker.phone, tier: l.tier, status: l.status, accessRole: l.accessRole, allowInstantBook: l.allowInstantBook, coHostSeesNet: l.coHostSeesNet, assignedPropertyIds: assignedIds(l.assignedPropertyIds) }} />
          ))}
        </ul>
      )}
    </div>
  );
}
