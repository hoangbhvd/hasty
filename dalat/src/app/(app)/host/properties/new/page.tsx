import { PropertyForm } from "@/components/property-form";
import { requireUser } from "@/lib/session";
import { hostFacilities } from "@/lib/facilities";
import { createPropertyAction } from "../actions";
import { prisma } from "@/lib/db";

export default async function NewPropertyPage({ searchParams }: { searchParams: Promise<{ facilityId?: string }> }) {
  const { facilityId } = await searchParams;
  const user = await requireUser();
  const facilities = await hostFacilities(user.id);
  const chosen = facilities.find((f) => f.id === facilityId);
  // cơ sở đang ẩn với CTV thì căn thêm mới cũng mặc định ẩn
  const flags = chosen ? await prisma.property.findMany({ where: { facilityId: chosen.id }, select: { isPublicDirectory: true } }) : [];
  const hidden = flags.length > 0 && flags.every((p) => !p.isPublicDirectory);
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Thêm căn mới</h1>
      <PropertyForm
        action={createPropertyAction} submitLabel="Tạo căn" facilities={facilities}
        defaults={chosen ? { facilityId: chosen.id, facility: chosen, isPublicDirectory: !hidden } : undefined}
      />
    </div>
  );
}
