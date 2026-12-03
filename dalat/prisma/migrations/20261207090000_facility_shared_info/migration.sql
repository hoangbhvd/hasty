ALTER TABLE "facilities" ADD COLUMN "area" "DalatArea" NOT NULL DEFAULT 'KHAC',
  ADD COLUMN "owner_name" TEXT, ADD COLUMN "owner_phone" TEXT, ADD COLUMN "caretaker_phone" TEXT;
ALTER TABLE "properties" ADD COLUMN "own_fields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Cơ sở lấy thông tin từ các căn đang có (giá trị đầu tiên không trống, theo thứ tự tạo căn)
UPDATE "facilities" f SET
  "area"            = coalesce((SELECT p.area FROM properties p WHERE p.facility_id = f.id AND p.area <> 'KHAC' ORDER BY p.created_at LIMIT 1), 'KHAC'),
  "address"         = coalesce(nullif(f.address, ''), (SELECT p.address FROM properties p WHERE p.facility_id = f.id AND p.address <> '' ORDER BY p.created_at LIMIT 1)),
  "google_maps_url" = coalesce(f.google_maps_url, (SELECT p.google_maps_url FROM properties p WHERE p.facility_id = f.id AND p.google_maps_url <> '' ORDER BY p.created_at LIMIT 1)),
  "owner_name"      = (SELECT p.external_host_name FROM properties p WHERE p.facility_id = f.id AND p.external_host_name <> '' ORDER BY p.created_at LIMIT 1),
  "owner_phone"     = (SELECT p.external_host_phone FROM properties p WHERE p.facility_id = f.id AND p.external_host_phone <> '' ORDER BY p.created_at LIMIT 1),
  "caretaker_phone" = (SELECT p.caretaker_phone FROM properties p WHERE p.facility_id = f.id AND p.caretaker_phone <> '' ORDER BY p.created_at LIMIT 1);

-- Căn trống thì lấy theo cơ sở; căn đã có giá trị khác cơ sở thì giữ nguyên và đánh dấu "sửa riêng"
CREATE FUNCTION inherit_facility(p properties, f facilities) RETURNS properties LANGUAGE plpgsql AS $$
BEGIN
  p.own_fields := ARRAY[]::TEXT[];
  IF p.area = 'KHAC' OR p.area = f.area THEN p.area := f.area; ELSE p.own_fields := p.own_fields || 'area'::text; END IF;
  IF coalesce(btrim(p.address), '') = '' OR lower(btrim(p.address)) = lower(btrim(coalesce(f.address, ''))) THEN p.address := f.address; ELSE p.own_fields := p.own_fields || 'address'::text; END IF;
  IF coalesce(p.google_maps_url, '') = '' OR p.google_maps_url = f.google_maps_url THEN p.google_maps_url := f.google_maps_url; ELSE p.own_fields := p.own_fields || 'googleMapsUrl'::text; END IF;
  IF coalesce(p.external_host_name, '') = '' OR p.external_host_name = f.owner_name THEN p.external_host_name := f.owner_name; ELSE p.own_fields := p.own_fields || 'externalHostName'::text; END IF;
  IF coalesce(p.external_host_phone, '') = '' OR p.external_host_phone = f.owner_phone THEN p.external_host_phone := f.owner_phone; ELSE p.own_fields := p.own_fields || 'externalHostPhone'::text; END IF;
  IF coalesce(p.caretaker_phone, '') = '' OR p.caretaker_phone = f.caretaker_phone THEN p.caretaker_phone := f.caretaker_phone; ELSE p.own_fields := p.own_fields || 'caretakerPhone'::text; END IF;
  RETURN p;
END $$;

DO $$
DECLARE p properties; f facilities; n properties;
BEGIN
  FOR p IN SELECT * FROM properties WHERE facility_id IS NOT NULL LOOP
    SELECT * INTO f FROM facilities WHERE id = p.facility_id;
    n := inherit_facility(p, f);
    UPDATE properties SET area = n.area, address = n.address, google_maps_url = n.google_maps_url, external_host_name = n.external_host_name,
      external_host_phone = n.external_host_phone, caretaker_phone = n.caretaker_phone, own_fields = n.own_fields WHERE id = p.id;
  END LOOP;
END $$;

-- Thêm căn không chọn cơ sở: vào cơ sở cùng địa chỉ (kế thừa thông tin), hoặc tạo cơ sở mới từ chính thông tin của căn
CREATE OR REPLACE FUNCTION assign_facility() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f facilities; addr text := nullif(lower(btrim(NEW.address)), '');
BEGIN
  IF NEW.facility_id IS NOT NULL THEN RETURN NEW; END IF;
  IF addr IS NOT NULL THEN
    SELECT * INTO f FROM facilities
     WHERE host_id IS NOT DISTINCT FROM NEW.host_id AND created_by_broker_id IS NOT DISTINCT FROM NEW.created_by_broker_id
       AND lower(btrim(address)) = addr
     ORDER BY created_at LIMIT 1;
    IF FOUND THEN NEW := inherit_facility(NEW, f); NEW.facility_id := f.id; RETURN NEW; END IF;
  END IF;
  INSERT INTO facilities (host_id, created_by_broker_id, name, address, google_maps_url, area, owner_name, owner_phone, caretaker_phone)
  VALUES (NEW.host_id, NEW.created_by_broker_id, NEW.name, NEW.address, NEW.google_maps_url, NEW.area, NEW.external_host_name, NEW.external_host_phone, NEW.caretaker_phone)
  RETURNING * INTO f;
  NEW.facility_id := f.id;
  RETURN NEW;
END $$;
