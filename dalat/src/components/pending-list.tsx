import { BrokerTrustCard } from "@/components/broker-trust-card";
import { FacilityRequestActions, PendingActions } from "@/components/pending-request";
import { brokerTrust } from "@/lib/broker-trust";
import { prisma } from "@/lib/db";
import { pendingFacilityWhere, pendingLinkWhere } from "@/lib/links";

const broker = { select: { fullName: true, phone: true, avatarUrl: true, brokerBio: true } } as const;

export async function pendingRequests(hostId: string) {
  const [grants, links, facilities] = await Promise.all([
    prisma.facilityAccess.findMany({ where: pendingFacilityWhere(hostId), include: { facility: { select: { name: true } }, link: { include: { broker } } }, orderBy: { createdAt: "asc" } }),
    prisma.hostBrokerLink.findMany({ where: pendingLinkWhere(hostId), include: { broker }, orderBy: { id: "asc" } }),
    prisma.facility.findMany({ where: { hostId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const items = [
    ...grants.map((g) => ({ key: g.id, brokerId: g.link.brokerId, broker: g.link.broker, note: g.requestNote, linkId: g.linkId, grant: { id: g.id, facility: g.facility.name, newPartner: g.link.status !== "APPROVED" } })),
    ...links.map((l) => ({ key: l.id, brokerId: l.brokerId, broker: l.broker, note: l.requestNote, linkId: l.id, grant: null })),
  ];
  const trusts = await Promise.all(items.map((i) => brokerTrust(i.brokerId)));
  return items.map((i, k) => ({ ...i, trust: trusts[k], facilities }));
}

/** Yêu cầu xin cộng tác đang chờ: hồ sơ CTV, cơ sở xin, lời nhắn, Chấp nhận / Từ chối. */
export function PendingList({ requests }: { requests: Awaited<ReturnType<typeof pendingRequests>> }) {
  return (
    <ul className="space-y-3">
      {requests.map((r) => (
        <li key={r.key} className="space-y-3 rounded border border-black bg-white p-3 shadow-brutal-sm">
          {r.grant && <p className="rounded border border-black bg-secondary px-3 py-2 text-sm">Xin cộng tác ở <strong>{r.grant.facility}</strong></p>}
          <BrokerTrustCard name={r.broker.fullName} avatarUrl={r.broker.avatarUrl} phone={r.broker.phone} bio={r.broker.brokerBio} stats={r.trust} />
          {r.note && <blockquote className="border-l-4 border-black bg-muted p-2 text-sm">“{r.note}”</blockquote>}
          {r.grant
            ? <FacilityRequestActions accessId={r.grant.id} name={r.broker.fullName} facility={r.grant.facility} askTier={r.grant.newPartner} />
            : <PendingActions linkId={r.linkId} name={r.broker.fullName} facilities={r.facilities} />}
        </li>
      ))}
    </ul>
  );
}
