import { prisma } from "@/lib/db";
import { buildQuote, fetchOccupying, specialRows } from "@/lib/bookings";
import { freeRoomIds, wholeUnitAvailable } from "@/lib/availability";
import { effectiveAccess } from "@/lib/staff";
import { parseDateOnly, todayVn } from "@/lib/format";
import { Field } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { GroupBookingForm, type GroupProperty } from "@/components/group-booking-form";

/** Chọn ngày → tích nguyên căn và/hoặc phòng lẻ ở nhiều căn → một lần tạo cho cùng một khách. */
export async function GroupBookingPlanner({
  as, userId, basePath, params,
}: {
  as: "HOST" | "BROKER";
  userId: string;
  basePath: string;
  params: { checkIn?: string; checkOut?: string };
}) {
  const checkIn = params.checkIn ? parseDateOnly(params.checkIn) : null;
  const checkOut = params.checkOut ? parseDateOnly(params.checkOut) : null;
  const datesOk = !!(checkIn && checkOut && checkOut > checkIn);

  let list: GroupProperty[] = [];
  if (datesOk) {
    const links = as === "BROKER" ? await prisma.hostBrokerLink.findMany({ where: { brokerId: userId, status: "APPROVED" } }) : [];
    const all = await prisma.property.findMany({
      where: { sourceType: "HOST_MANAGED", hostId: as === "HOST" ? userId : { in: links.map((l) => l.hostId) } },
      include: { rooms: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    });
    const visible = all.flatMap((p): { p: (typeof all)[number]; tier: "STANDARD" | "VIP" | "AGENCY" | null; instant: boolean }[] => {
      if (as === "HOST") return [{ p, tier: null, instant: true }];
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
        return q.missing.length === 0 && q.total > 0 ? q.total : null;
      };
      const free = new Set(freeRoomIds(occ, p.rooms.map((r) => r.id)));
      return {
        id: p.id, name: p.name,
        instant,
        whole: p.allowWholeUnit ? { free: wholeUnitAvailable(occ), net: price("WHOLE_UNIT", []) } : null,
        rooms: p.allowIndividualRooms ? p.rooms.map((r) => ({ id: r.id, name: r.name, maxGuests: r.maxGuests, free: free.has(r.id), net: price("ROOMS", [r.id]) })) : [],
      };
    }));
  }

  return (
    <div className="space-y-5">
      <form method="GET" action={basePath} className="space-y-4 rounded border border-black bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Check-in" htmlFor="checkIn"><Input id="checkIn" name="checkIn" type="date" min={as === "BROKER" ? todayVn() : undefined} defaultValue={params.checkIn} className="h-11 text-base" required /></Field>
          <Field label="Check-out" htmlFor="checkOut"><Input id="checkOut" name="checkOut" type="date" defaultValue={params.checkOut} className="h-11 text-base" required /></Field>
        </div>
        <Button type="submit" variant="outline" className="h-11">Xem căn, phòng còn trống</Button>
      </form>
      {datesOk && (list.length === 0
        ? <p className="text-sm text-muted-foreground">Chưa có căn nào để đặt.</p>
        : <GroupBookingForm key={`${params.checkIn}-${params.checkOut}`} as={as} properties={list} checkIn={params.checkIn!} checkOut={params.checkOut!} />)}
    </div>
  );
}
