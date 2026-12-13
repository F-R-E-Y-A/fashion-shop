#!/bin/sh
# Ap migration roi moi khoi dong. Migration that bai thi container dung ngay, khong chay API tren luoc do lech.
set -e

echo "[entrypoint] prisma migrate deploy ..."
npx prisma migrate deploy

# Seed tuy chon chi upsert danh muc va bang tra cuu; san pham phai import rieng.
# Khong bat seed lap lai tren moi truong production.
if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] SEED_ON_START=true, nap danh muc va bang tra cuu ..."
  # Seed da dong goi thanh mot tep luc build (npm run seed:bundle, apps/api/Dockerfile): khong can tsx
  # va khong can chep tung tep nguon ma seed import. Tren may van chay `npm run db:seed` (tsx).
  node prisma/seed/seed.bundle.mjs
fi

echo "[entrypoint] khoi dong API (${APP_VERSION:-?} / ${GIT_SHA:-?})"
exec node dist/main.js
