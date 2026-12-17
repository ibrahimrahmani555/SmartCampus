CREATE TYPE "booking_status" AS ENUM ('EN_ATTENTE', 'APPROUVEE', 'REFUSEE', 'ANNULEE');
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	"motif" text NOT NULL,
	"statut" "booking_status" DEFAULT 'EN_ATTENTE' NOT NULL,
	"motif_refus" text,
	"serie_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_fin_after_debut_check" CHECK ("fin" > "debut"),
	CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
	CONSTRAINT "bookings_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX "bookings_room_period_idx" ON "bookings" ("room_id","debut","fin");
--> statement-breakpoint
CREATE INDEX "bookings_user_id_idx" ON "bookings" ("user_id");
