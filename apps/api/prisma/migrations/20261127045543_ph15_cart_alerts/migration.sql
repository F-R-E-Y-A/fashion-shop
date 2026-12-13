-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "notification_type" ADD VALUE 'CART_PRICE_DROP';
ALTER TYPE "notification_type" ADD VALUE 'CART_LOW_STOCK';

-- CreateTable
CREATE TABLE "notification_cart_alerts" (
    "cart_item_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "baseline_price" DECIMAL(12,2),
    "notified_price" DECIMAL(12,2),
    "low_stock_notified_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_cart_alerts_pkey" PRIMARY KEY ("cart_item_id")
);

-- AddForeignKey
ALTER TABLE "notification_cart_alerts" ADD CONSTRAINT "notification_cart_alerts_cart_item_id_fkey" FOREIGN KEY ("cart_item_id") REFERENCES "cart_items"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
