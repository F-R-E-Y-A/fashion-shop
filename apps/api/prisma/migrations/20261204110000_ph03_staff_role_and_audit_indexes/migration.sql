-- PH-03 (#198): Bo sung vai STAFF vao danh muc roles va chi muc cho bang audit_logs.
INSERT INTO "roles" ("code", "name")
VALUES ('STAFF', 'Staff')
ON CONFLICT ("code") DO NOTHING;

CREATE INDEX "audit_logs_created_at_idx" ON "public"."audit_logs"("created_at");
CREATE INDEX "audit_logs_action_created_at_idx" ON "public"."audit_logs"("action", "created_at");
CREATE INDEX "audit_logs_entity_type_created_at_idx" ON "public"."audit_logs"("entity_type", "created_at");
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "public"."audit_logs"("actor_user_id", "created_at");
CREATE INDEX "audit_logs_entity_id_action_idx" ON "public"."audit_logs"("entity_id", "action");
