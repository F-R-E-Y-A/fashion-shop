-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "notification_type" ADD VALUE 'RETURN_APPROVED';
ALTER TYPE "notification_type" ADD VALUE 'REVIEW_APPROVED';
ALTER TYPE "notification_type" ADD VALUE 'VOUCHER_EXPIRING';
ALTER TYPE "notification_type" ADD VALUE 'RETURN_REQUESTED';
ALTER TYPE "notification_type" ADD VALUE 'LOW_STOCK';
ALTER TYPE "notification_type" ADD VALUE 'PAYMENT_REVIEW';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "event_key" TEXT,
ADD COLUMN     "sequence" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id","type")
);

-- CreateTable
CREATE TABLE "notification_stock_alerts" (
    "variant_id" UUID NOT NULL,

    CONSTRAINT "notification_stock_alerts_pkey" PRIMARY KEY ("variant_id")
);

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient" VARCHAR NOT NULL,
    "subject" VARCHAR NOT NULL,
    "text" TEXT NOT NULL,
    "html" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_id" UUID,
    "lease_until" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "failed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_outbox_sent_at_failed_at_available_at_idx" ON "email_outbox"("sent_at", "failed_at", "available_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_for_admin_sequence_idx" ON "notifications"("user_id", "for_admin", "sequence");

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Preserve the shared admin history as one copy for each existing administrator.
INSERT INTO public.notifications (
    user_id, for_admin, type, title, message, link, is_read, order_id, event_key, created_at, updated_at
)
SELECT admins.user_id, TRUE, n.type, n.title, n.message, n.link, n.is_read, n.order_id,
    'legacy:' || n.id, n.created_at, n.updated_at
FROM public.notifications n
CROSS JOIN (
    SELECT ur.user_id FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
    WHERE r.code = 'ADMIN'
) admins
WHERE n.for_admin AND n.user_id IS NULL;

CREATE UNIQUE INDEX "notifications_user_id_for_admin_event_key_key"
    ON public.notifications (user_id, for_admin, event_key);

CREATE SEQUENCE public.notification_delivery_sequence OWNED BY public.notifications.sequence;

WITH existing AS (
    SELECT id, row_number() OVER (ORDER BY created_at, id) AS position FROM public.notifications
)
UPDATE public.notifications n SET sequence = existing.position
FROM existing WHERE n.id = existing.id;

SELECT setval('public.notification_delivery_sequence', coalesce(max(sequence), 0) + 1, false)
FROM public.notifications;

-- Assign cursors at commit. A regular nextval() on INSERT lets a later cursor become visible
-- while an earlier transaction is still open, which would leave a hole in Last-Event-ID replay.
CREATE FUNCTION public.assign_notification_sequence()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(15133, 1);
    UPDATE public.notifications SET sequence = nextval('public.notification_delivery_sequence')
    WHERE id = NEW.id AND sequence = 0;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER assign_notification_sequence
AFTER INSERT ON public.notifications
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.assign_notification_sequence();
