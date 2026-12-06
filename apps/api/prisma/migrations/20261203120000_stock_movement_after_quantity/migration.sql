-- BUG-031: luu ton sau dieu chinh bat bien de doi chieu idempotency ADJUSTMENT khong phu thuoc currentQty.
ALTER TABLE "public"."stock_movements"
  ADD COLUMN "after_quantity" INTEGER;

-- BUG-039: cho phep ghi StockMovement ADJUSTMENT voi delta=0 khi khoi tao ton 0 (after_quantity = 0)
-- de giu tron idempotency requestKey va dau vet kiem toan.
ALTER TABLE "public"."stock_movements"
  DROP CONSTRAINT "stock_movements_quantity_delta_nonzero_ck",
  ADD CONSTRAINT "stock_movements_quantity_delta_nonzero_ck"
  CHECK (quantity_delta <> 0 OR (movement_type = 'ADJUSTMENT' AND after_quantity = 0));
