-- Lam giau catalog V2.1 (ADR-216): so hieu, dang mac, dip mac, loai anh, anh danh muc, bang bo phoi.
-- Phan Prisma sinh bang `prisma migrate diff --from-config-datasource --to-schema prisma/schema`;
-- khoi viet tay o cuoi tep: backfill style_number, CHECK, seed bon dip mac, trigger catalog revision.

-- CreateEnum
CREATE TYPE "product_fit" AS ENUM ('SLIM', 'REGULAR', 'RELAXED', 'OVERSIZE');

-- CreateEnum
CREATE TYPE "attribute_source" AS ENUM ('CRAWL', 'RULE', 'ADMIN');

-- CreateEnum
CREATE TYPE "image_kind" AS ENUM ('MODEL', 'FLAT', 'DETAIL');

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "image_alt" VARCHAR,
ADD COLUMN     "image_url" VARCHAR;

-- AlterTable
ALTER TABLE "product_images" ADD COLUMN     "kind" "image_kind";

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "fit" "product_fit",
ADD COLUMN     "fit_source" "attribute_source",
ADD COLUMN     "style_number" INTEGER;

-- CreateTable
CREATE TABLE "occasions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR NOT NULL,
    "name" VARCHAR NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occasions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_occasions" (
    "product_id" UUID NOT NULL,
    "occasion_id" UUID NOT NULL,
    "source" "attribute_source" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_occasions_pkey" PRIMARY KEY ("product_id","occasion_id")
);

-- CreateTable
CREATE TABLE "looks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR NOT NULL,
    "title" VARCHAR NOT NULL,
    "note" TEXT,
    "audience" VARCHAR(8),
    "occasion_id" UUID,
    "cover_image_url" VARCHAR,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "source" "attribute_source" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "looks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "look_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "look_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "color_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "look_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "occasions_code_key" ON "occasions"("code");

-- CreateIndex
CREATE INDEX "product_occasions_occasion_id_idx" ON "product_occasions"("occasion_id");

-- CreateIndex
CREATE UNIQUE INDEX "looks_slug_key" ON "looks"("slug");

-- CreateIndex
CREATE INDEX "looks_occasion_id_idx" ON "looks"("occasion_id");

-- CreateIndex
CREATE INDEX "look_items_product_id_idx" ON "look_items"("product_id");

-- CreateIndex
CREATE INDEX "look_items_color_id_idx" ON "look_items"("color_id");

-- CreateIndex
CREATE UNIQUE INDEX "look_items_look_id_product_id_key" ON "look_items"("look_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_style_number_key" ON "products"("style_number");

-- AddForeignKey
ALTER TABLE "product_occasions" ADD CONSTRAINT "product_occasions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "product_occasions" ADD CONSTRAINT "product_occasions_occasion_id_fkey" FOREIGN KEY ("occasion_id") REFERENCES "occasions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "looks" ADD CONSTRAINT "looks_occasion_id_fkey" FOREIGN KEY ("occasion_id") REFERENCES "occasions"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "look_items" ADD CONSTRAINT "look_items_look_id_fkey" FOREIGN KEY ("look_id") REFERENCES "looks"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "look_items" ADD CONSTRAINT "look_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "look_items" ADD CONSTRAINT "look_items_color_id_fkey" FOREIGN KEY ("color_id") REFERENCES "colors"("id") ON DELETE SET NULL ON UPDATE NO ACTION;


-- Viet tay ------------------------------------------------------------------------------------

-- So hieu theo thu tu tao (created_at, id). Mon tao sau migration nhan max + 1 trong giao dich tao
-- (src/modules/products/style-number.ts), nen so khong doi khi sua hay an san pham.
UPDATE "products" AS p
SET "style_number" = n."rn"
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS "rn" FROM "products") AS n
WHERE p."id" = n."id";

-- Prisma khong mo ta CHECK (nhu products_audience_check o ph01_search_audience), nen viet tay.
ALTER TABLE "products"
  ADD CONSTRAINT "products_style_number_check" CHECK ("style_number" IS NULL OR "style_number" > 0);
-- Co dang mac thi phai biet nguon, va nguoc lai: luat chuan hoa doc nguon de khong ghi de ADMIN.
ALTER TABLE "products"
  ADD CONSTRAINT "products_fit_source_check" CHECK (("fit" IS NULL) = ("fit_source" IS NULL));
-- Quan tri sua dang/dip thi danh dau 'fit', 'occasions' de importer va luat khong ghi de
-- (src/modules/products/product-content.ts ADMIN_CONTENT_FIELDS).
ALTER TABLE "products" DROP CONSTRAINT "products_admin_content_fields_allowed";
ALTER TABLE "products"
  ADD CONSTRAINT "products_admin_content_fields_allowed" CHECK (
    admin_content_fields <@ ARRAY['name','description','material','careInstructions','fit','occasions']::TEXT[]
    AND cardinality(admin_content_fields) <= 6
  );
ALTER TABLE "looks"
  ADD CONSTRAINT "looks_audience_check" CHECK ("audience" IS NULL OR "audience" IN ('nam', 'nu', 'unisex'));

-- Bon dip mac co dinh cua V2.1; ma trung voi attributes.occasions cua du lieu crawl.
INSERT INTO "occasions" ("code", "name", "sort_order") VALUES
  ('CONG_SO', 'Công sở', 1),
  ('HANG_NGAY', 'Hằng ngày', 2),
  ('THE_THAO', 'Thể thao', 3),
  ('DU_LICH', 'Du lịch', 4)
ON CONFLICT ("code") DO NOTHING;

-- Bang moi doi ket qua loc theo dip va bo phoi: tang catalog revision nhu cac bang catalog khac
-- (ph11_live_revision), de bo nho tim kiem va SSE nap lai.
CREATE TRIGGER occasions_bump_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "occasions"
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_catalog_revision();
CREATE TRIGGER product_occasions_bump_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "product_occasions"
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_catalog_revision();
CREATE TRIGGER looks_bump_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "looks"
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_catalog_revision();
CREATE TRIGGER look_items_bump_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "look_items"
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_catalog_revision();
