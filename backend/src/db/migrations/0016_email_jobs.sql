CREATE TYPE "email_job_type" AS ENUM ('confirmation', 'reminder');
--> statement-breakpoint
CREATE TYPE "email_job_status" AS ENUM ('pending', 'processing', 'sent', 'failed');
--> statement-breakpoint
CREATE TABLE "email_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"type" "email_job_type" NOT NULL,
	"status" "email_job_status" DEFAULT 'pending' NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_jobs_booking_type_unique" UNIQUE("booking_id", "type")
);
--> statement-breakpoint
ALTER TABLE "email_jobs" ADD CONSTRAINT "email_jobs_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "email_jobs_status_available_idx" ON "email_jobs" USING btree ("status", "available_at");
