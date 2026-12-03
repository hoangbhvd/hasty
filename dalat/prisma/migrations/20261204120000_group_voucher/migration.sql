ALTER TABLE "bookings" ADD COLUMN "group_voucher_token" UUID,
  ADD COLUMN "rental_label" TEXT,
  ADD COLUMN "group_rental_label" TEXT;
CREATE INDEX "bookings_group_voucher_token_idx" ON "bookings"("group_voucher_token");
-- Đơn ghép đã tạo trước đó: cấp token phiếu chung
UPDATE "bookings" b SET "group_voucher_token" = g.t
  FROM (SELECT "group_id", gen_random_uuid() AS t FROM "bookings" WHERE "group_id" IS NOT NULL GROUP BY "group_id") g
  WHERE b."group_id" = g."group_id";
