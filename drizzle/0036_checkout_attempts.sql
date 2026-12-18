ALTER TABLE "checkout_slots" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "checkout_slots" ADD COLUMN "attempts_since" timestamp with time zone;