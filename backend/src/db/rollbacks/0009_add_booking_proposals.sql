ALTER TABLE "bookings"
	DROP CONSTRAINT "bookings_proposed_fin_after_debut_check",
	DROP CONSTRAINT "bookings_proposal_fields_consistent_check",
	DROP CONSTRAINT "bookings_proposed_room_id_rooms_id_fk",
	DROP COLUMN "proposed_motif",
	DROP COLUMN "proposed_fin",
	DROP COLUMN "proposed_debut",
	DROP COLUMN "proposed_room_id";
