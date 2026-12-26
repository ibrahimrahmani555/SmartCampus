CREATE TABLE "booking_decision_views" (
	"user_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_decision_views_pkey" PRIMARY KEY("user_id", "booking_id"),
	CONSTRAINT "booking_decision_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade,
	CONSTRAINT "booking_decision_views_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade
);
