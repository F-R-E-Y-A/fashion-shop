-- PH-11 A2 (ADR-236): don cua khach vang lai. Don van o bang orders cua Duy (user_id trong);
-- hai bang moi cua checkout chi giu gio khach luc dat, dong y du lieu va ma truy cap da bam.
-- ORDER_LOOKUP: OTP tra cuu don bang ma don + email, dung chung chinh sach OTP cua auth.
-- AlterEnum
ALTER TYPE "otp_purpose" ADD VALUE 'ORDER_LOOKUP';

-- CreateTable
CREATE TABLE "guest_orders" (
    "order_id" UUID NOT NULL,
    "guest_token" VARCHAR(64) NOT NULL,
    "data_consent_at" TIMESTAMPTZ(3) NOT NULL,
    "marketing_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "claimed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_orders_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "guest_order_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_order_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "guest_orders_guest_token_idx" ON "guest_orders"("guest_token");

-- CreateIndex
CREATE UNIQUE INDEX "guest_order_tokens_token_hash_key" ON "guest_order_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "guest_order_tokens_order_id_idx" ON "guest_order_tokens"("order_id");

-- AddForeignKey
ALTER TABLE "guest_orders" ADD CONSTRAINT "guest_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "guest_order_tokens" ADD CONSTRAINT "guest_order_tokens_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "guest_orders"("order_id") ON DELETE CASCADE ON UPDATE NO ACTION;

