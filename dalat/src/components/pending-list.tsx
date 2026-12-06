import { BrokerTrustCard } from "@/components/broker-trust-card";
import { PendingActions } from "@/components/pending-request";
import { brokerTrust } from "@/lib/broker-trust";
import { prisma } from "@/lib/db";

export const pendingRequests = async (hostId: string) => {
  const links = await prisma.hostBrokerLink.findMany({
    where: { hostId, status: "PENDING" },
    include: { broker: { select: { fullName: true, phone: true, avatarUrl: true, brokerBio: true } } },
    orderBy: { id: "asc" },
  });
  const trusts = await Promise.all(links.map((l) => brokerTrust(l.brokerId)));
  return links.map((l, i) => ({ ...l, trust: trusts[i] }));
};

/** Yêu cầu xin cộng tác đang chờ: hồ sơ CTV, lời nhắn, Chấp nhận / Từ chối. */
export function PendingList({ requests }: { requests: Awaited<ReturnType<typeof pendingRequests>> }) {
  return (
    <ul className="space-y-3">
      {requests.map((l) => (
        <li key={l.id} className="space-y-3 rounded border border-black bg-white p-3 shadow-brutal-sm">
          <BrokerTrustCard name={l.broker.fullName} avatarUrl={l.broker.avatarUrl} phone={l.broker.phone} bio={l.broker.brokerBio} stats={l.trust} />
          {l.requestNote && <blockquote className="border-l-4 border-black bg-muted p-2 text-sm">“{l.requestNote}”</blockquote>}
          <PendingActions linkId={l.id} name={l.broker.fullName} />
        </li>
      ))}
    </ul>
  );
}
