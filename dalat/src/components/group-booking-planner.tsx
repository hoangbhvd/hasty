import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { buildQuote, fetchOccupying, specialRows } from "@/lib/bookings";
import { freeRoomIds, wholeUnitAvailable } from "@/lib/availability";
import { effectiveAccess, LINK_SCOPE } from "@/lib/staff";
import { parseDateOnly, todayVn } from "@/lib/format";
import { StayDates } from "@/components/stay-dates";
import { Field, Select } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { GroupBookingForm, type GroupProperty, type Pick } from "@/components/group-booking-form";
import { parseVoucherConfig } from "@/lib/voucher-config";

/** Tạo booking cho một CƠ SỞ: chọn ngày → tích nhiều căn nguyên và/hoặc phòng thuộc các căn. */
export type PlannerParams = { facilityId?: string; propertyId?: string; checkIn?: string; checkOut?: string; type?: string; rooms?: string | string[]; intent?: string };

export async function GroupBookingPlanner({
  as, userId, basePath, params,
}: {
  as: "HOST" | "BROKER";
  userId: string;
  basePath: string;
  params: PlannerParams;
}) {
  const checkIn = params.checkIn ? parseDateOnly(params.checkIn) : null;
  const checkOut = params.checkOut ? parseDateOnly(params.checkOut) : null;
  const datesOk = !!(checkIn && checkOut && checkOut > checkIn);

  const links = as === "BROKER" ? await prisma.hostBrokerLink.findMany({ where: { brokerId: userId, status: "APPROVED" }, include: LINK_SCOPE }) : [];
  const where: Prisma.PropertyWhereInput = as === "HOST"
    ? { sourceType: "HOST_MANAGED", hostId: userId }
    : { OR: [{ sourceType: "HOST_MANAGED", hostId: { in: links.map((l) => l.hostId) } }, { sourceType: "BROKER_EXTERNAL", createdByBrokerId: userId }] };
  // Cơ sở người dùng được đặt (CTV: bỏ căn không có quyền)
  const bookable = (await prisma.property.findMany({
    where: { AND: [where, { facilityId: { not: null } }] },
    select: { id: true, hostId: true, sourceType: true, facility: { select: { id: true, name: true, address: true } } },
  })).filter((p) => {
    if (as === "HOST" || p.sourceType === "BROKER_EXTERNAL") return true;
    const eff = effectiveAccess(links.find((l) => l.hostId === p.hostId)!, p.id);
    return !eff.none && eff.role !== "CARETAKER";
  });
  const facilities = [...new Map(bookable.map((p) => [p.facility!.id, p.facility!])).values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const from = bookable.find((p) => p.id === params.propertyId); // đi từ lịch / trang của một căn
  const facility = facilities.find((f) => f.id === (params.facilityId ?? from?.facility!.id)) ?? facilities[0];

  let list: GroupProperty[] = [];
  if (datesOk && facility) {
    const all = await prisma.property.findMany({
      where: { AND: [where, { facilityId: facility.id }] },
      include: { rooms: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    });
    const visible = all.flatMap((p): { p: (typeof all)[number]; tier: "STANDARD" | "VIP" | "AGENCY" | null; instant: boolean }[] => {
      if (as === "HOST" || p.sourceType === "BROKER_EXTERNAL") return [{ p, tier: null, instant: true }];
      const link = links.find((l) => l.hostId === p.hostId)!;
      const eff = effectiveAccess(link, p.id);
      if (eff.none || eff.role === "CARETAKER") return [];
      return [{ p, tier: link.tier, instant: eff.instant }];
    });
    const occupying = await fetchOccupying(prisma, visible.map((v) => v.p.id), checkIn, checkOut);
    list = await Promise.all(visible.map(async ({ p, tier, instant }) => {
      const occ = occupying.get(p.id) ?? [];
      const specials = await specialRows(prisma, p.id, checkIn, checkOut);
      const price = (type: "WHOLE_UNIT" | "ROOMS", ids: string[]) => {
        const q = buildQuote(p, specials, tier, checkIn, checkOut, type, ids);
        const ok = q.missing.length === 0 && q.total > 0;
        return { net: ok ? q.total : null, nightly: ok ? q.perNight.map((n) => n.amount) : null };
      };
      const free = new Set(freeRoomIds(occ, p.rooms.map((r) => r.id)));
      return {
        id: p.id, name: p.name,
        instant,
        external: p.sourceType === "BROKER_EXTERNAL",
        whole: p.allowWholeUnit ? { free: wholeUnitAvailable(occ), ...price("WHOLE_UNIT", []) } : null,
        rooms: p.allowIndividualRooms ? p.rooms.map((r) => ({ id: r.id, name: r.name, maxGuests: r.maxGuests, free: free.has(r.id), ...price("ROOMS", [r.id]) })) : [],
      };
    }));
  }

  // Chọn sẵn theo nơi đi tới: phòng đã chọn ở lịch trống, hoặc nguyên căn bấm từ lịch của căn đó
  const initial: Record<string, Pick> = {};
  const target = list.find((p) => p.id === params.propertyId);
  if (target) {
    const wanted = [params.rooms ?? []].flat();
    const rooms = target.rooms.filter((r) => r.free && wanted.includes(r.id)).map((r) => r.id);
    if (rooms.length) initial[target.id] = { whole: false, rooms };
    else if (params.type !== "ROOMS" && target.whole?.free) initial[target.id] = { whole: true, rooms: [] };
  }
  const external = bookable.some((p) => p.facility!.id === facility?.id && p.sourceType === "BROKER_EXTERNAL");
  const template = facility ? await prisma.facility.findUnique({ where: { id: facility.id }, select: { voucherConfig: true } }) : null;

  return (
    <div className="space-y-5">
      <form method="GET" action={basePath} className="space-y-4 rounded border border-black bg-white p-4">
        {facilities.length > 0 && (
          <Field label="Cơ sở" htmlFor="facilityId">
            <Select id="facilityId" name="facilityId" defaultValue={facility?.id} options={facilities.map((f) => ({ value: f.id, label: f.address ? `${f.name} — ${f.address}` : f.name }))} />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <StayDates key={`${params.checkIn}-${params.checkOut}`} min={as === "BROKER" && !external ? todayVn() : undefined} defaultIn={params.checkIn} defaultOut={params.checkOut} />
        </div>
        <Button type="submit" variant="outline" className="h-11">Xem căn, phòng còn trống</Button>
      </form>
      {!facility && <p className="text-sm text-muted-foreground">Chưa có cơ sở nào để đặt.</p>}
      {datesOk && facility && (list.length === 0
        ? <p className="text-sm text-muted-foreground">Cơ sở chưa có căn nào để đặt.</p>
        : <GroupBookingForm key={`${facility.id}-${params.checkIn}-${params.checkOut}`} as={as} properties={list} initial={initial} intent={params.intent}
            checkIn={params.checkIn!} checkOut={params.checkOut!} defaultTimes={parseVoucherConfig(template?.voucherConfig).stay_times} />)}
    </div>
  );
}
