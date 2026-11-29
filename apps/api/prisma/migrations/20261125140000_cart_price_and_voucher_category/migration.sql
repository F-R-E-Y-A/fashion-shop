-- AlterTable
ALTER TABLE "cart_items" ADD COLUMN     "acknowledged_price" DECIMAL(12,2);

UPDATE "cart_items" AS item
SET "acknowledged_price" = COALESCE(variant."sale_price", variant."list_price")
FROM "product_variants" AS variant
WHERE variant."id" = item."product_variant_id";

-- AlterTable
ALTER TABLE "vouchers" ADD COLUMN     "category_slug" VARCHAR;
