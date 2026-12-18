CREATE TABLE "room_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	"motif" text,
	CONSTRAINT "room_closures_fin_after_debut_check" CHECK ("fin" > "debut"),
	CONSTRAINT "room_closures_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX "room_closures_room_period_idx" ON "room_closures" ("room_id","debut","fin");
