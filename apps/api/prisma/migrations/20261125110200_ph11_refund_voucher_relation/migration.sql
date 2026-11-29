-- CreateIndex
CREATE INDEX "refunds_voucher_code_idx" ON "refunds"("voucher_code");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_voucher_code_fkey" FOREIGN KEY ("voucher_code") REFERENCES "vouchers"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
