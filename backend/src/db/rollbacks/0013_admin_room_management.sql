ALTER TABLE "rooms" DROP CONSTRAINT "rooms_max_duration_positive_check";
--> statement-breakpoint
ALTER TABLE "rooms" DROP COLUMN "photo_urls";
--> statement-breakpoint
ALTER TABLE "rooms" DROP COLUMN "max_duration_minutes";
--> statement-breakpoint
ALTER TABLE "rooms" DROP COLUMN "opening_hours";
--> statement-breakpoint
ALTER TABLE "rooms" DROP COLUMN "accessible_pmr";
