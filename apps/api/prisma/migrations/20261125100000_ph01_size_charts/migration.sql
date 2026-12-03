-- CreateEnum
CREATE TYPE "size_system" AS ENUM ('ALPHA', 'NUMERIC_WAIST', 'FREE');

-- CreateEnum
CREATE TYPE "measurement_kind" AS ENUM ('BODY', 'GARMENT');

-- CreateEnum
CREATE TYPE "size_chart_fit" AS ENUM ('SLIM', 'REGULAR', 'OVERSIZE');

-- CreateEnum
CREATE TYPE "fit_preference" AS ENUM ('TIGHT', 'REGULAR', 'LOOSE');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "size_chart_id" UUID,
ADD COLUMN     "size_chart_managed_by_admin" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "sizes" ADD COLUMN     "system" "size_system" NOT NULL DEFAULT 'ALPHA';

UPDATE "sizes"
SET "system" = CASE
    WHEN "code" = 'FREE' THEN 'FREE'::"size_system"
    WHEN "code" ~ '^[0-9]+$' THEN 'NUMERIC_WAIST'::"size_system"
    ELSE 'ALPHA'::"size_system"
END;

-- CreateTable
CREATE TABLE "measurement_types" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "measurement_kind" NOT NULL,
    "unit" VARCHAR(2) NOT NULL,
    "how_to_measure" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "measurement_types_pkey" PRIMARY KEY ("code"),
    CONSTRAINT "measurement_types_unit_check" CHECK ("unit" IN ('cm', 'kg'))
);

-- CreateTable
CREATE TABLE "size_charts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "category_id" UUID,
    "fit" "size_chart_fit" NOT NULL DEFAULT 'REGULAR',
    "note" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "size_charts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_chart_entries" (
    "size_chart_id" UUID NOT NULL,
    "size_id" UUID NOT NULL,
    "measurement_code" VARCHAR(32) NOT NULL,
    "min_value" SMALLINT NOT NULL,
    "max_value" SMALLINT NOT NULL,

    CONSTRAINT "size_chart_entries_pkey" PRIMARY KEY ("size_chart_id","size_id","measurement_code"),
    CONSTRAINT "size_chart_entries_range_check" CHECK (0 < "min_value" AND "min_value" <= "max_value" AND "max_value" <= 400)
);

-- CreateTable
CREATE TABLE "user_body_profiles" (
    "user_id" UUID NOT NULL,
    "height_cm" SMALLINT NOT NULL,
    "weight_kg" SMALLINT NOT NULL,
    "chest_cm" SMALLINT,
    "waist_cm" SMALLINT,
    "hip_cm" SMALLINT,
    "fit_preference" "fit_preference" NOT NULL DEFAULT 'REGULAR',
    "consent_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_body_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "user_body_profiles_measurements_check" CHECK (
        "height_cm" BETWEEN 70 AND 250 AND "weight_kg" BETWEEN 8 AND 350
        AND ("chest_cm" IS NULL OR "chest_cm" BETWEEN 35 AND 250)
        AND ("waist_cm" IS NULL OR "waist_cm" BETWEEN 35 AND 250)
        AND ("hip_cm" IS NULL OR "hip_cm" BETWEEN 35 AND 250)
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "size_charts_category_id_key" ON "size_charts"("category_id");

-- CreateIndex
CREATE INDEX "size_chart_entries_size_id_idx" ON "size_chart_entries"("size_id");

-- CreateIndex
CREATE INDEX "size_chart_entries_measurement_code_idx" ON "size_chart_entries"("measurement_code");

-- CreateIndex
CREATE INDEX "products_size_chart_id_idx" ON "products"("size_chart_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_size_chart_id_fkey" FOREIGN KEY ("size_chart_id") REFERENCES "size_charts"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "size_charts" ADD CONSTRAINT "size_charts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "size_chart_entries" ADD CONSTRAINT "size_chart_entries_size_chart_id_fkey" FOREIGN KEY ("size_chart_id") REFERENCES "size_charts"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "size_chart_entries" ADD CONSTRAINT "size_chart_entries_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "sizes"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "size_chart_entries" ADD CONSTRAINT "size_chart_entries_measurement_code_fkey" FOREIGN KEY ("measurement_code") REFERENCES "measurement_types"("code") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "user_body_profiles" ADD CONSTRAINT "user_body_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
