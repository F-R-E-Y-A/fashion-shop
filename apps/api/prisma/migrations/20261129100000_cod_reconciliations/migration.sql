-- CreateEnum
CREATE TYPE "cod_reconciliation_status" AS ENUM ('PENDING', 'AWAITING_TRANSFER', 'MATCHED', 'MISMATCH', 'RESOLVED');

-- CreateTable
CREATE TABLE "cod_reconciliations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "tracking_number" VARCHAR NOT NULL,
    "expected_amount" DECIMAL(12,2) NOT NULL,
    "carrier_cod_amount" DECIMAL(12,2) NOT NULL,
    "carrier_failed_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "carrier_collected" BOOLEAN NOT NULL DEFAULT false,
    "carrier_collected_at" TIMESTAMPTZ(3),
    "carrier_transferred" BOOLEAN NOT NULL DEFAULT false,
    "carrier_transferred_at" TIMESTAMPTZ(3),
    "status" "cod_reconciliation_status" NOT NULL,
    "issue" VARCHAR(40),
    "checked_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_by" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution_note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cod_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cod_reconciliations_order_id_key" ON "cod_reconciliations"("order_id");

-- CreateIndex
CREATE INDEX "cod_reconciliations_status_checked_at_idx" ON "cod_reconciliations"("status", "checked_at");

-- AddForeignKey
ALTER TABLE "cod_reconciliations" ADD CONSTRAINT "cod_reconciliations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

