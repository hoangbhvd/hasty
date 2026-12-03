-- Cấp "Cơ sở" phía trên Căn: Cơ sở → Căn (properties) → Phòng (rooms)
CREATE TABLE "facilities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "host_id" UUID,
  "created_by_broker_id" UUID,
  "name" TEXT NOT NULL,
  "address" TEXT,
  "google_maps_url" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "facilities_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "facilities_host_id_idx" ON "facilities"("host_id");
ALTER TABLE "properties" ADD COLUMN "facility_id" UUID;
CREATE INDEX "properties_facility_id_idx" ON "properties"("facility_id");
ALTER TABLE "properties" ADD CONSTRAINT "properties_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Thêm căn mà không chọn cơ sở: gắn vào cơ sở cùng chủ, cùng địa chỉ; chưa có thì tạo mới theo tên căn
CREATE FUNCTION assign_facility() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fid uuid; addr text := nullif(lower(btrim(NEW.address)), '');
BEGIN
  IF NEW.facility_id IS NOT NULL THEN RETURN NEW; END IF;
  IF addr IS NOT NULL THEN
    SELECT id INTO fid FROM facilities
     WHERE host_id IS NOT DISTINCT FROM NEW.host_id AND created_by_broker_id IS NOT DISTINCT FROM NEW.created_by_broker_id
       AND lower(btrim(address)) = addr
     ORDER BY created_at LIMIT 1;
  END IF;
  IF fid IS NULL THEN
    INSERT INTO facilities (host_id, created_by_broker_id, name, address, google_maps_url)
    VALUES (NEW.host_id, NEW.created_by_broker_id, NEW.name, NEW.address, NEW.google_maps_url) RETURNING id INTO fid;
  END IF;
  NEW.facility_id := fid;
  RETURN NEW;
END $$;
CREATE TRIGGER "properties_assign_facility" BEFORE INSERT ON "properties" FOR EACH ROW EXECUTE FUNCTION assign_facility();

-- Căn đã có: các căn cùng chủ và cùng địa chỉ vào chung một cơ sở; không có địa chỉ thì mỗi căn một cơ sở
DO $$
DECLARE g record; fid uuid;
BEGIN
  FOR g IN
    SELECT host_id, created_by_broker_id, array_agg(id ORDER BY created_at) AS ids, count(*) AS n,
           (array_agg(name ORDER BY created_at))[1] AS name, (array_agg(address ORDER BY created_at))[1] AS address,
           (array_agg(google_maps_url ORDER BY created_at) FILTER (WHERE google_maps_url IS NOT NULL))[1] AS maps
      FROM properties
     GROUP BY host_id, created_by_broker_id, coalesce(nullif(lower(btrim(address)), ''), id::text)
  LOOP
    INSERT INTO facilities (host_id, created_by_broker_id, name, address, google_maps_url)
    VALUES (g.host_id, g.created_by_broker_id, CASE WHEN g.n > 1 THEN btrim(g.address) ELSE g.name END, g.address, g.maps) RETURNING id INTO fid;
    UPDATE properties SET facility_id = fid WHERE id = ANY (g.ids);
  END LOOP;
END $$;
