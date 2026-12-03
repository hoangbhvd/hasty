-- Homestay ngoài của CTV đặt như căn trên app (nguyên căn / phòng lẻ, chặn trùng). Booking ghi tay cũ coi là nguyên căn,
-- ghi chú phòng (manual_room_info) giữ nguyên.
UPDATE "bookings" SET "booking_type" = 'WHOLE_UNIT' WHERE "booking_type" = 'EXTERNAL_MANUAL';
UPDATE "properties" p SET "allow_individual_rooms" = true
 WHERE p."source_type" = 'BROKER_EXTERNAL' AND EXISTS (SELECT 1 FROM "rooms" r WHERE r."property_id" = p."id");
