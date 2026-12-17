ALTER TABLE "bookings"
	ADD COLUMN "proposed_room_id" uuid,
	ADD COLUMN "proposed_debut" timestamp with time zone,
	ADD COLUMN "proposed_fin" timestamp with time zone,
	ADD COLUMN "proposed_motif" text;
--> statement-breakpoint
ALTER TABLE "bookings"
	ADD CONSTRAINT "bookings_proposed_room_id_rooms_id_fk"
	FOREIGN KEY ("proposed_room_id") REFERENCES "public"."rooms"("id");
--> statement-breakpoint
ALTER TABLE "bookings"
	ADD CONSTRAINT "bookings_proposal_fields_consistent_check"
	CHECK (
		("proposed_room_id" IS NULL AND "proposed_debut" IS NULL AND "proposed_fin" IS NULL AND "proposed_motif" IS NULL)
		OR
		("proposed_room_id" IS NOT NULL AND "proposed_debut" IS NOT NULL AND "proposed_fin" IS NOT NULL AND "proposed_motif" IS NOT NULL)
	);
--> statement-breakpoint
ALTER TABLE "bookings"
	ADD CONSTRAINT "bookings_proposed_fin_after_debut_check"
	CHECK ("proposed_fin" IS NULL OR "proposed_fin" > "proposed_debut");
