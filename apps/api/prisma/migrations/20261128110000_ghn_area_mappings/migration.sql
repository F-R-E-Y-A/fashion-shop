-- CreateTable
CREATE TABLE "ghn_area_mappings" (
    "area_id" UUID NOT NULL,
    "source" VARCHAR NOT NULL,
    "province_id" INTEGER NOT NULL,
    "province_name" VARCHAR NOT NULL,
    "ward_id" INTEGER NOT NULL,
    "ward_name" VARCHAR NOT NULL,
    "district_id" INTEGER,
    "legacy_ward_code" VARCHAR,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ghn_area_mappings_pkey" PRIMARY KEY ("area_id","source")
);

-- CreateIndex
CREATE UNIQUE INDEX "ghn_area_mappings_source_ward_id_key" ON "ghn_area_mappings"("source", "ward_id");

-- AddForeignKey
ALTER TABLE "ghn_area_mappings" ADD CONSTRAINT "ghn_area_mappings_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "administrative_areas"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
