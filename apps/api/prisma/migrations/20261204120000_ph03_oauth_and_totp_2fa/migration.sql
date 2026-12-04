-- PH-03 #199: 2FA TOTP + recovery codes cho ADMIN va dang nhap OAuth (Google, Zalo).

CREATE TYPE "public"."oauth_provider" AS ENUM ('GOOGLE', 'ZALO');

ALTER TABLE "public"."users"
  ADD COLUMN "totp_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "totp_secret_encrypted" VARCHAR,
  ADD COLUMN "totp_enabled_at" TIMESTAMPTZ(3);

CREATE TABLE "public"."user_recovery_codes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "code_hash" VARCHAR NOT NULL,
  "used_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_recovery_codes_user_id_used_at_idx"
  ON "public"."user_recovery_codes" ("user_id", "used_at");

ALTER TABLE "public"."user_recovery_codes"
  ADD CONSTRAINT "user_recovery_codes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;

CREATE TABLE "public"."user_oauth_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "provider" "public"."oauth_provider" NOT NULL,
  "provider_user_id" VARCHAR NOT NULL,
  "email" VARCHAR,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_oauth_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_oauth_accounts_provider_provider_user_id_key"
  ON "public"."user_oauth_accounts" ("provider", "provider_user_id");

CREATE INDEX "user_oauth_accounts_user_id_idx"
  ON "public"."user_oauth_accounts" ("user_id");

ALTER TABLE "public"."user_oauth_accounts"
  ADD CONSTRAINT "user_oauth_accounts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
  ON DELETE CASCADE ON UPDATE NO ACTION;
