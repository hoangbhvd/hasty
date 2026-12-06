import { requireUser } from "@/lib/session";
import { Collapse } from "@/components/collapse";
import { groupDirectory, listDirectory } from "@/lib/directory";
import { DirectoryCard, DirectoryFacilityCard } from "@/components/directory-card";
import { Field, Select } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { AREA_LABEL, ROAD_LABEL, enumOptions } from "@/lib/labels";
import { AreaEnum } from "@/lib/validators";

type SP = { area?: string; road?: string; mode?: string; bbq?: string; ac?: string; pet?: string; karaoke?: string };

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const items = await listDirectory(user.id, {
    area: sp.area && AreaEnum.safeParse(sp.area).success ? sp.area : undefined,
    road: sp.road,
    mode: sp.mode === "whole" || sp.mode === "rooms" ? sp.mode : undefined,
    bbq: !!sp.bbq, ac: !!sp.ac, pet: !!sp.pet, karaoke: !!sp.karaoke,
  });
  const chk = (name: keyof SP, label: string) => (
    <label className="inline-flex h-11 items-center gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={!!sp[name]} className="size-5" />{label}</label>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Tìm cơ sở cộng tác</h1>
        <p className="text-sm text-muted-foreground">Cơ sở chủ nhà đang cho cộng tác viên thấy. Bạn chỉ xem thông tin cơ bản; giá Net, lịch trống và kho ảnh sẽ mở sau khi chủ nhà duyệt.</p>
      </div>
      <Collapse title="Bộ lọc" open={Object.keys(sp).length > 0}>
      <form className="space-y-2">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Khu vực" htmlFor="d-area"><Select id="d-area" name="area" defaultValue={sp.area ?? ""} options={[{ value: "", label: "Tất cả" }, ...enumOptions(AREA_LABEL)]} /></Field>
          <Field label="Xe vào được" htmlFor="d-road"><Select id="d-road" name="road" defaultValue={sp.road ?? ""} options={[{ value: "", label: "Bất kỳ" }, ...enumOptions(ROAD_LABEL)]} /></Field>
          <Field label="Hình thức" htmlFor="d-mode"><Select id="d-mode" name="mode" defaultValue={sp.mode ?? ""} options={[{ value: "", label: "Tất cả" }, { value: "whole", label: "Nguyên căn" }, { value: "rooms", label: "Phòng lẻ" }]} /></Field>
        </div>
        <div className="flex flex-wrap gap-x-4">{chk("bbq", "BBQ")}{chk("ac", "Máy lạnh")}{chk("pet", "Thú cưng")}{chk("karaoke", "Karaoke")}</div>
        <Button type="submit" className="h-11">Lọc</Button>
      </form>
      </Collapse>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Chưa có cơ sở nào phù hợp.</p>
      ) : (
        <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groupDirectory(items).map((units) => units.length === 1
            ? <DirectoryCard key={units[0].id} p={units[0]} />
            : <DirectoryFacilityCard key={units[0].facilityId} units={units} />)}
        </ul>
      )}
    </div>
  );
}
