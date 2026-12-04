-- PH-03 (#197 Viec 84): Ghi chu noi bo don hang + chi muc created_at cho loc/xuat CSV theo ngay.
ALTER TABLE "public"."orders"
ADD COLUMN "internal_note" VARCHAR(2000);

CREATE INDEX "orders_created_at_idx" ON "public"."orders"("created_at");
