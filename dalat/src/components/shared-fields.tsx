import { Field, Select } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { AREA_LABEL, enumOptions } from "@/lib/labels";

export type SharedValues = {
  area?: string | null; address?: string | null; googleMapsUrl?: string | null;
  externalHostName?: string | null; externalHostPhone?: string | null; caretakerPhone?: string | null;
};
export type FacilityValues = { area: string; address: string | null; googleMapsUrl: string | null; ownerName: string | null; ownerPhone: string | null; caretakerPhone: string | null };

/**
 * Các ô thông tin chung trong form CĂN: để trống = theo cơ sở (giá trị cơ sở hiện mờ trong ô), nhập vào = sửa riêng.
 */
export function SharedFields({ own = {}, ownFields = [], facility }: { own?: SharedValues; ownFields?: string[]; facility?: FacilityValues | null }) {
  const value = (k: keyof SharedValues) => (ownFields.includes(k) ? (own[k] ?? "") : "");
  const hint = (v: string | null | undefined) => (v ? `Theo cơ sở: ${v}` : "Theo cơ sở");
  const input = (k: keyof SharedValues, label: string, fv: string | null | undefined, type = "text") => (
    <Field label={label} htmlFor={`s-${k}`}>
      <Input id={`s-${k}`} name={k} type={type} defaultValue={value(k)} placeholder={hint(fv)} className="h-11 text-base" />
    </Field>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Khu vực" htmlFor="s-area">
        <Select id="s-area" name="area" defaultValue={value("area")} options={[{ value: "", label: facility ? `Theo cơ sở: ${AREA_LABEL[facility.area as keyof typeof AREA_LABEL]}` : "Theo cơ sở" }, ...enumOptions(AREA_LABEL)]} />
      </Field>
      {input("address", "Địa chỉ", facility?.address)}
      {input("googleMapsUrl", "Link Google Maps", facility?.googleMapsUrl, "url")}
      {input("externalHostName", "Tên chủ nhà", facility?.ownerName)}
      {input("externalHostPhone", "SĐT chủ nhà", facility?.ownerPhone, "tel")}
      {input("caretakerPhone", "SĐT quản gia", facility?.caretakerPhone, "tel")}
    </div>
  );
}
