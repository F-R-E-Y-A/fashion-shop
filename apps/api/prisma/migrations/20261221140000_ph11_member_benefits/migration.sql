-- ADR-238 (PR A3): quyen loi thanh vien.
-- Quyen loi 1: nguong freeship rieng cho don dat bang tai khoan.
-- Quyen loi 5: ma chao mung (don dau dat bang tai khoan, moi SDT nhan hang mot lan).
ALTER TABLE "public"."shop_settings"
  ADD COLUMN "member_free_ship_threshold" DECIMAL(12,2) NOT NULL DEFAULT 350000;

ALTER TABLE "public"."vouchers"
  ADD COLUMN "is_welcome" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "public"."voucher_usages"
  ADD COLUMN "recipient_phone" VARCHAR(20);

CREATE INDEX "voucher_usages_voucher_id_recipient_phone_idx"
  ON "public"."voucher_usages"("voucher_id", "recipient_phone");
