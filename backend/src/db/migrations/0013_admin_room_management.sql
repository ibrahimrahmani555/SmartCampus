ALTER TABLE "rooms" ADD COLUMN "accessible_pmr" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "opening_hours" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "max_duration_minutes" integer DEFAULT 240 NOT NULL;
--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "photo_urls" text[] DEFAULT ARRAY[]::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_max_duration_positive_check" CHECK ("rooms"."max_duration_minutes" > 0);
