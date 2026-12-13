-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "carrier_shipping_fee" DECIMAL(12,2),
ADD COLUMN     "estimated_delivery_at" TIMESTAMPTZ(3),
ADD COLUMN     "shipping_fee_source" VARCHAR(16);
