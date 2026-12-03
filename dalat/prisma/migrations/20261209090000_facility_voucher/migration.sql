-- Mẫu phiếu xác nhận chuyển lên cấp cơ sở (các căn dùng chung)
ALTER TABLE "facilities" ADD COLUMN "voucher_config" JSONB;

-- Lấy mẫu đã chỉnh của căn tạo sớm nhất trong cơ sở; cột cũ ở căn được giữ nguyên
UPDATE "facilities" f SET "voucher_config" = (
  SELECT p."voucher_config" FROM "properties" p
   WHERE p."facility_id" = f."id" AND p."voucher_config" IS NOT NULL AND jsonb_typeof(p."voucher_config") = 'object'
   ORDER BY p."created_at", p."id" LIMIT 1);
