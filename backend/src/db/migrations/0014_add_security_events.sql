CREATE TABLE "security_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"consecutive_failures" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "security_events_consecutive_failures_check" CHECK ("consecutive_failures" >= 3)
);
--> statement-breakpoint
CREATE INDEX "security_events_created_at_idx" ON "security_events" ("created_at");
