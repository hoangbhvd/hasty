#!/usr/bin/env bash
# Đổi địa chỉ công khai của bucket R2 trong DB (khi bỏ tên miền cũ của bucket).
# Dùng (trong dalat/ trên VPS):
#   ./deploy/rewrite-r2-url.sh https://img.cu.vn https://img.moi.vn          # chạy thử, KHÔNG ghi (ROLLBACK), chỉ in số dòng sẽ đổi
#   ./deploy/rewrite-r2-url.sh https://img.cu.vn https://img.moi.vn --apply   # ghi thật
set -euo pipefail
cd "$(dirname "$0")/.."
OLD="${1:?thiếu địa chỉ cũ}"; NEW="${2:?thiếu địa chỉ mới}"; OLD="${OLD%/}"; NEW="${NEW%/}"
END=ROLLBACK; [ "${3:-}" = "--apply" ] && END=COMMIT
C="docker compose -f docker-compose.prod.yml --env-file .env"

$C exec -T db psql -U dalat -d dalat -v ON_ERROR_STOP=1 -v old="$OLD" -v new="$NEW" <<SQL
BEGIN;
\echo === users.avatar_url
UPDATE users SET avatar_url = replace(avatar_url, :'old', :'new') WHERE avatar_url LIKE :'old' || '%';
\echo === properties.cover_image_url
UPDATE properties SET cover_image_url = replace(cover_image_url, :'old', :'new') WHERE cover_image_url LIKE :'old' || '%';
\echo === property_media.url
UPDATE property_media SET url = replace(url, :'old', :'new') WHERE url LIKE :'old' || '%';
\echo === property_media.thumb_url
UPDATE property_media SET thumb_url = replace(thumb_url, :'old', :'new') WHERE thumb_url LIKE :'old' || '%';
\echo === transactions.bill_image_url
UPDATE transactions SET bill_image_url = replace(bill_image_url, :'old', :'new') WHERE bill_image_url LIKE :'old' || '%';
\echo === properties.voucher_config
UPDATE properties SET voucher_config = replace(voucher_config::text, :'old', :'new')::jsonb WHERE voucher_config::text LIKE '%' || :'old' || '%';
\echo === facilities.voucher_config
UPDATE facilities SET voucher_config = replace(voucher_config::text, :'old', :'new')::jsonb WHERE voucher_config::text LIKE '%' || :'old' || '%';
\echo === messages.metadata
UPDATE messages SET metadata = replace(metadata::text, :'old', :'new')::jsonb WHERE metadata::text LIKE '%' || :'old' || '%';
$END;
SQL
[ "$END" = ROLLBACK ] && echo "(Chạy thử: chưa ghi gì. Thêm --apply để ghi thật.)" || echo "Đã ghi."
