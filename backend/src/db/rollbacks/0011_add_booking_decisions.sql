ALTER TABLE "bookings"
	DROP CONSTRAINT "bookings_decided_by_users_id_fk",
	DROP COLUMN "decided_at",
	DROP COLUMN "decided_by";
