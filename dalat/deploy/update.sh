#!/usr/bin/env bash
# Cập nhật Đà Lạt Homestay trên VPS: kéo code mới, build lại, khởi động lại (migration chạy tự động khi `web` khởi động).
# Dùng (trong thư mục dalat/):  ./deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "Thiếu file .env (sao chép từ .env.production.example)"; exit 1; }
C="docker compose -f docker-compose.prod.yml --env-file .env"

echo "==> Lấy code mới"
git pull --ff-only

echo "==> Tải image build sẵn từ GitHub (commit $(git rev-parse --short HEAD))"
IMG=ghcr.io/hoangbhvd/hasty-dalat
SHA=$(git rev-parse HEAD)
for i in $(seq 1 60); do
  docker pull -q "$IMG:$SHA" >/dev/null 2>&1 && break
  [ "$i" = 60 ] && { echo "Chưa có image cho commit này sau 15 phút. Xem tiến độ build ở GitHub → Actions (nếu lỗi 'denied': package chưa để Public)."; exit 1; }
  echo "  chưa có image (GitHub đang build?) — thử lại sau 15s ($i/60)"; sleep 15
done
docker tag "$IMG:$SHA" "$IMG:latest"

echo "==> Khởi động"
$C up -d

echo "==> Chờ web khoẻ"
for i in $(seq 1 40); do
  s=$($C ps --format '{{.Service}} {{.Health}}' | awk '$1=="web"{print $2}')
  [ "$s" = "healthy" ] && { echo "web: healthy"; break; }
  sleep 3
  [ "$i" = 40 ] && { echo "web chưa healthy — xem log:  $C logs --tail 80 web"; exit 1; }
done
$C ps
