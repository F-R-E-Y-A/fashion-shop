-- CreateTable
CREATE TABLE "public"."shop_settings" (
    "id" VARCHAR(32) NOT NULL DEFAULT 'default',
    "shop_name" VARCHAR(120) NOT NULL DEFAULT 'F.R.E.Y.A.',
    "tax_code" VARCHAR(32) NOT NULL DEFAULT '',
    "hotline" VARCHAR(32) NOT NULL DEFAULT '',
    "free_ship_threshold" DECIMAL(12,2) NOT NULL DEFAULT 500000,
    "low_stock_threshold" INTEGER NOT NULL DEFAULT 5,
    "homepage_config" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_settings_pkey" PRIMARY KEY ("id")
);
