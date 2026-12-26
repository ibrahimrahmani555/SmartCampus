ALTER TABLE "sessions" ADD COLUMN "role_at_login" "user_role";
--> statement-breakpoint
UPDATE "sessions" AS session
SET "role_at_login" = app_user."role"
FROM "users" AS app_user
WHERE app_user."id" = session."user_id";
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "role_at_login" SET NOT NULL;
