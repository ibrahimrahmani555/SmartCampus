ALTER TABLE "bookings"
	ADD COLUMN "decided_by" uuid,
	ADD COLUMN "decided_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bookings"
	ADD CONSTRAINT "bookings_decided_by_users_id_fk"
	FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;
