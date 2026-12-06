-- Duyệt cộng tác riêng cho từng cơ sở. Liên kết cũ giữ all_facilities = true (quyền như trước).
ALTER TABLE "host_broker_links" ADD COLUMN "all_facilities" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "facility_access" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "link_id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "status" "LinkStatus" NOT NULL DEFAULT 'PENDING',
  "request_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "responded_at" TIMESTAMP(3),
  CONSTRAINT "facility_access_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "facility_access_link_id_facility_id_key" ON "facility_access"("link_id", "facility_id");
CREATE INDEX "facility_access_facility_id_idx" ON "facility_access"("facility_id");
ALTER TABLE "facility_access" ADD CONSTRAINT "facility_access_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "host_broker_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "facility_access" ADD CONSTRAINT "facility_access_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
