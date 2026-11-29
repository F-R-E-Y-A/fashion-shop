-- CreateEnum
CREATE TYPE "refund_channel" AS ENUM ('ORIGINAL', 'BANK_TRANSFER', 'VOUCHER');

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "account_cipher" TEXT,
ADD COLUMN     "account_holder" TEXT,
ADD COLUMN     "account_iv" TEXT,
ADD COLUMN     "account_last4" VARCHAR(4),
ADD COLUMN     "account_tag" TEXT,
ADD COLUMN     "bank_bin" VARCHAR(6),
ADD COLUMN     "channel" "refund_channel" NOT NULL DEFAULT 'ORIGINAL',
ADD COLUMN     "consent_at" TIMESTAMPTZ(3),
ADD COLUMN     "erase_after" TIMESTAMPTZ(3),
ADD COLUMN     "receipt_key" TEXT,
ADD COLUMN     "transfer_reference" TEXT,
ADD COLUMN     "voucher_code" TEXT,
ALTER COLUMN "return_id" DROP NOT NULL;

-- Các lần chuyển khoản đã ghi sổ trước khi bổ sung cột kênh.
UPDATE refunds SET channel = 'BANK_TRANSFER',
  transfer_reference = substr(external_refund_id, length('REFUND:MANUAL:') + 1)
WHERE external_refund_id LIKE 'REFUND:MANUAL:%';
